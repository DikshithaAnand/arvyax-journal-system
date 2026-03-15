require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const NodeCache = require('node-cache');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// Database file path
const DB_FILE = path.join(__dirname, 'journal-data.json');

// Initialize JSON database
let db = { entries: [] };
if (fs.existsSync(DB_FILE)) {
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (err) {
    console.log('Creating new database file');
  }
}

// Save database function
function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// Initialize cache (TTL: 1 hour)
const cache = new NodeCache({ stdTTL: 3600 });

// Middleware
app.use(cors());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use('/api/', limiter);

// LLM Integration
async function analyzeEmotionWithLLM(text) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  
  if (!apiKey) {
    return fallbackAnalysis(text);
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-20241022',
        max_tokens: 500,
        messages: [{
          role: 'user',
          content: `Analyze the emotional content of this journal entry and provide a structured response.

Journal Entry: "${text}"

Respond ONLY with a JSON object in this exact format (no markdown, no backticks):
{
  "emotion": "single word emotion like calm, anxious, happy, sad, peaceful, stressed, etc.",
  "keywords": ["3-5 relevant keywords from the text"],
  "summary": "One sentence summary of the user's experience"
}`
        }]
      })
    });

    if (!response.ok) {
      return fallbackAnalysis(text);
    }

    const data = await response.json();
    const content = data.content[0].text;
    const cleaned = content.replace(/```json|```/g, '').trim();
    const analysis = JSON.parse(cleaned);
    return analysis;
  } catch (error) {
    console.error('Error calling LLM API:', error.message);
    return fallbackAnalysis(text);
  }
}

function fallbackAnalysis(text) {
  const lowerText = text.toLowerCase();
  let emotion = 'neutral';
  if (lowerText.match(/calm|peace|relax|serene|tranquil/)) emotion = 'calm';
  else if (lowerText.match(/happy|joy|great|wonderful|amazing/)) emotion = 'happy';
  else if (lowerText.match(/sad|down|depressed|unhappy/)) emotion = 'sad';
  else if (lowerText.match(/anxious|worried|stress|nervous/)) emotion = 'anxious';
  else if (lowerText.match(/angry|frustrated|annoyed/)) emotion = 'angry';
  
  const words = text.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(word => word.length > 4);
  const keywords = [...new Set(words)].slice(0, 5);
  const summary = `User experienced ${emotion} feelings during the session`;
  
  return { emotion, keywords, summary };
}

// API ENDPOINTS

// 1. Create Journal Entry
app.post('/api/journal', async (req, res) => {
  try {
    const { userId, ambience, text } = req.body;
    
    if (!userId || !ambience || !text) {
      return res.status(400).json({ 
        error: 'Missing required fields: userId, ambience, text' 
      });
    }

    const entry = {
      id: db.entries.length + 1,
      userId,
      ambience,
      text,
      emotion: null,
      keywords: null,
      summary: null,
      createdAt: new Date().toISOString()
    };

    db.entries.push(entry);
    saveDB();

    // Analyze in background
    analyzeEmotionWithLLM(text).then(analysis => {
      const entryIndex = db.entries.findIndex(e => e.id === entry.id);
      if (entryIndex !== -1) {
        db.entries[entryIndex].emotion = analysis.emotion;
        db.entries[entryIndex].keywords = analysis.keywords;
        db.entries[entryIndex].summary = analysis.summary;
        saveDB();
        cache.del(`entries_${userId}`);
        cache.del(`insights_${userId}`);
      }
    }).catch(err => {
      console.error('Background analysis error:', err);
    });
    
    res.status(201).json({
      id: entry.id,
      userId,
      ambience,
      text,
      message: 'Journal entry created successfully'
    });
  } catch (error) {
    console.error('Error creating journal entry:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 2. Get All Entries for User
app.get('/api/journal/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    
    const cacheKey = `entries_${userId}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      return res.json(cached);
    }
    
    const entries = db.entries
      .filter(e => e.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    cache.set(cacheKey, entries);
    res.json(entries);
  } catch (error) {
    console.error('Error fetching entries:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 3. Analyze Text with LLM
app.post('/api/journal/analyze', async (req, res) => {
  try {
    const { text } = req.body;
    
    if (!text) {
      return res.status(400).json({ error: 'Missing required field: text' });
    }

    const cacheKey = `analysis_${Buffer.from(text).toString('base64').slice(0, 50)}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      return res.json({ ...cached, cached: true });
    }

    const analysis = await analyzeEmotionWithLLM(text);
    cache.set(cacheKey, analysis);
    res.json(analysis);
  } catch (error) {
    console.error('Error analyzing text:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 4. Get User Insights
app.get('/api/journal/insights/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    
    const cacheKey = `insights_${userId}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      return res.json(cached);
    }
    
    const userEntries = db.entries.filter(e => e.userId === userId);
    const totalEntries = userEntries.length;
    
    // Top emotion
    const emotions = {};
    userEntries.forEach(e => {
      if (e.emotion) {
        emotions[e.emotion] = (emotions[e.emotion] || 0) + 1;
      }
    });
    const topEmotion = Object.keys(emotions).length > 0
      ? Object.entries(emotions).sort((a, b) => b[1] - a[1])[0][0]
      : 'unknown';
    
    // Most used ambience
    const ambiences = {};
    userEntries.forEach(e => {
      ambiences[e.ambience] = (ambiences[e.ambience] || 0) + 1;
    });
    const mostUsedAmbience = Object.keys(ambiences).length > 0
      ? Object.entries(ambiences).sort((a, b) => b[1] - a[1])[0][0]
      : 'unknown';
    
    // Recent keywords
    const allKeywords = [];
    userEntries
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 10)
      .forEach(e => {
        if (e.keywords) allKeywords.push(...e.keywords);
      });
    
    const keywordFreq = {};
    allKeywords.forEach(kw => {
      keywordFreq[kw] = (keywordFreq[kw] || 0) + 1;
    });
    
    const recentKeywords = Object.entries(keywordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([kw]) => kw);
    
    const insights = {
      totalEntries,
      topEmotion,
      mostUsedAmbience,
      recentKeywords
    };
    
    cache.set(cacheKey, insights);
    res.json(insights);
  } catch (error) {
    console.error('Error generating insights:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    database: fs.existsSync(DB_FILE) ? 'connected' : 'disconnected',
    cache: cache.getStats()
  });
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'client/build')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'client/build/index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Database: ${DB_FILE}`);
  console.log(`API available at http://localhost:${PORT}/api`);
});