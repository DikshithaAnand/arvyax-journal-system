# 🌲 ArvyaX Journal System

An AI-powered journal application that helps users reflect on their immersive nature sessions with emotion analysis and insights tracking.

## 📋 Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Environment Variables](#environment-variables)
- [Project Structure](#project-structure)
- [Testing](#testing)

## ✨ Features

### Core Features
- ✅ **Journal Entry Management** - Create and store journal entries with user ID, ambience type, and text
- ✅ **LLM Emotion Analysis** - Real-time emotion analysis using Claude AI (Anthropic)
- ✅ **User Insights** - Track total entries, top emotions, favorite ambience, and recent keywords
- ✅ **Caching System** - Smart caching for analysis results and user data to reduce API costs
- ✅ **Rate Limiting** - Built-in rate limiting to prevent API abuse

### Bonus Features Implemented
- ✅ **Caching** - In-memory caching with Node-Cache (1-hour TTL)
- ✅ **Rate Limiting** - 100 requests per 15 minutes per IP
- ✅ **Fallback Analysis** - Rule-based emotion detection when LLM is unavailable
- ✅ **Background Processing** - Async emotion analysis to improve response times

## 🛠️ Tech Stack

### Backend
- **Node.js** with Express.js
- **SQLite** (better-sqlite3) for database
- **Anthropic Claude API** for LLM emotion analysis
- **Node-Cache** for in-memory caching
- **Express-Rate-Limit** for API protection

### Frontend
- **React** 18
- **Vanilla CSS** (no framework dependencies)
- **Fetch API** for HTTP requests

### Database Schema
```sql
CREATE TABLE journal_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userId TEXT NOT NULL,
  ambience TEXT NOT NULL,
  text TEXT NOT NULL,
  emotion TEXT,
  keywords TEXT,
  summary TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## 📦 Prerequisites

- Node.js 16+ and npm
- Anthropic API key (optional - has fallback mode)

## 🚀 Installation

### 1. Clone the repository
```bash
git clone <repository-url>
cd journal-system
```

### 2. Install backend dependencies
```bash
npm install
```

### 3. Install frontend dependencies
```bash
cd client
npm install
cd ..
```

### 4. Set up environment variables
```bash
cp .env.example .env
```

Edit `.env` and add your Anthropic API key:
```env
ANTHROPIC_API_KEY=your_api_key_here
```

**Note:** The system will work without an API key using fallback rule-based analysis. Get a free API key at https://console.anthropic.com/

## 🏃 Running the Application

### Development Mode

#### Option 1: Run backend and frontend separately

**Terminal 1 - Backend:**
```bash
npm start
# Server runs on http://localhost:3001
```

**Terminal 2 - Frontend:**
```bash
cd client
npm start
# React app runs on http://localhost:3000
```

#### Option 2: Run both concurrently
```bash
npm run dev:full
```

### Production Mode

1. Build the React frontend:
```bash
cd client
npm run build
cd ..
```

2. Set environment to production:
```bash
export NODE_ENV=production
```

3. Start the server:
```bash
npm start
# Access at http://localhost:3001
```

## 📚 API Documentation

### Base URL
```
http://localhost:3001/api
```

### Endpoints

#### 1. Create Journal Entry
```http
POST /api/journal
Content-Type: application/json

{
  "userId": "123",
  "ambience": "forest",
  "text": "I felt calm today after listening to the rain."
}

Response: 201 Created
{
  "id": 1,
  "userId": "123",
  "ambience": "forest",
  "text": "I felt calm today after listening to the rain.",
  "message": "Journal entry created successfully"
}
```

#### 2. Get User Entries
```http
GET /api/journal/:userId

Response: 200 OK
[
  {
    "id": 1,
    "userId": "123",
    "ambience": "forest",
    "text": "I felt calm today...",
    "emotion": "calm",
    "keywords": ["rain", "nature", "peace"],
    "summary": "User experienced relaxation...",
    "createdAt": "2024-03-13T10:30:00.000Z"
  }
]
```

#### 3. Analyze Text with LLM
```http
POST /api/journal/analyze
Content-Type: application/json

{
  "text": "I felt calm today after listening to the rain"
}

Response: 200 OK
{
  "emotion": "calm",
  "keywords": ["rain", "nature", "peace"],
  "summary": "User experienced relaxation during the forest session"
}
```

#### 4. Get User Insights
```http
GET /api/journal/insights/:userId

Response: 200 OK
{
  "totalEntries": 8,
  "topEmotion": "calm",
  "mostUsedAmbience": "forest",
  "recentKeywords": ["focus", "nature", "rain"]
}
```

#### 5. Health Check
```http
GET /api/health

Response: 200 OK
{
  "status": "ok",
  "database": "connected",
  "cache": { "keys": 5, "hits": 10, "misses": 2 }
}
```

## 🔧 Environment Variables

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `PORT` | Server port | 3001 | No |
| `NODE_ENV` | Environment (development/production) | development | No |
| `ANTHROPIC_API_KEY` | Anthropic API key for LLM | - | No* |

*System works without API key using fallback analysis

## 📁 Project Structure

```
journal-system/
├── server.js              # Express server & API endpoints
├── package.json           # Backend dependencies
├── .env.example           # Environment template
├── journal.db             # SQLite database (auto-created)
├── README.md              # This file
├── ARCHITECTURE.md        # Architecture decisions
├── client/                # React frontend
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── App.js         # Main React component
│   │   ├── App.css        # Styles
│   │   ├── index.js       # React entry point
│   │   └── index.css
│   └── package.json       # Frontend dependencies
└── Dockerfile             # Docker configuration (optional)
```

## 🧪 Testing

### Test the API endpoints

1. **Create an entry:**
```bash
curl -X POST http://localhost:3001/api/journal \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "test-user",
    "ambience": "ocean",
    "text": "The waves were so peaceful today"
  }'
```

2. **Analyze text:**
```bash
curl -X POST http://localhost:3001/api/journal/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "I felt anxious during the mountain hike"}'
```

3. **Get entries:**
```bash
curl http://localhost:3001/api/journal/test-user
```

4. **Get insights:**
```bash
curl http://localhost:3001/api/journal/insights/test-user
```

### Frontend Testing

1. Open http://localhost:3000
2. Enter a journal entry
3. Click "Analyze" to see emotion analysis
4. Click "Save Entry" to store the entry
5. View your insights and previous entries

## 🎯 Key Implementation Details

### LLM Integration
- Uses **Claude 3.5 Haiku** model for fast, cost-effective analysis
- Structured JSON output for consistent parsing
- Error handling with automatic fallback
- Background processing for better UX

### Caching Strategy
- Analysis results cached by text hash
- User entries cached per userId
- Insights cached per userId
- 1-hour TTL for all cached data
- Automatic cache invalidation on new entries

### Rate Limiting
- 100 requests per 15 minutes per IP address
- Applied to all `/api/*` endpoints
- Prevents API abuse and reduces costs

### Database Design
- Indexed on `userId` and `createdAt` for fast queries
- Denormalized design for simplicity
- JSON storage for keywords array
- Timestamp tracking for all entries

## 🐛 Troubleshooting

### "Cannot find module" errors
```bash
npm install
cd client && npm install
```

### Port already in use
Change the PORT in `.env` or kill the process:
```bash
lsof -ti:3001 | xargs kill -9
```

### Database locked error
Close any other connections to `journal.db` or delete it to start fresh.

### LLM API errors
- Check your API key is correct in `.env`
- Verify you have API credits
- System will automatically use fallback analysis

## 📄 License

MIT

## 👥 Contributing

See assignment requirements for evaluation criteria.

---

**Built for ArvyaX Full-Stack Assignment**
