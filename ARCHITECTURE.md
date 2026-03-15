# 🏗️ Architecture Documentation

This document answers the key architecture questions for scaling and optimizing the ArvyaX Journal System.

## Table of Contents
1. [System Overview](#system-overview)
2. [Scaling to 100K Users](#scaling-to-100k-users)
3. [Reducing LLM Costs](#reducing-llm-costs)
4. [Caching Strategy](#caching-strategy)
5. [Security & Data Protection](#security--data-protection)
6. [Current Architecture](#current-architecture)
7. [Technology Choices](#technology-choices)

---

## System Overview

### Current Architecture

```
┌─────────────┐
│   Client    │ (React SPA)
│  Browser    │
└──────┬──────┘
       │ HTTP/HTTPS
       │
┌──────▼──────────────────────────────────┐
│     Express.js API Server (Node.js)     │
│  ┌────────────────────────────────┐    │
│  │  Rate Limiter (100/15min)      │    │
│  └────────────┬───────────────────┘    │
│               │                         │
│  ┌────────────▼───────────────────┐    │
│  │   API Routes                   │    │
│  │  - POST /api/journal           │    │
│  │  - GET  /api/journal/:userId   │    │
│  │  - POST /api/journal/analyze   │    │
│  │  - GET  /api/journal/insights  │    │
│  └────────────┬───────────────────┘    │
│               │                         │
│  ┌────────────▼───────────────────┐    │
│  │   Node-Cache (In-Memory)       │    │
│  │   TTL: 1 hour                  │    │
│  └────────────┬───────────────────┘    │
│               │                         │
│  ┌────────────▼───────────────────┐    │
│  │   SQLite Database              │    │
│  │   - journal_entries table      │    │
│  └────────────────────────────────┘    │
└──────────────┬──────────────────────────┘
               │
               │ HTTPS API Call
               │
┌──────────────▼──────────────┐
│   Anthropic Claude API      │
│   (claude-3-5-haiku)        │
│   + Fallback Rule Engine    │
└─────────────────────────────┘
```

### Data Flow

1. **Entry Creation:**
   - Client submits journal entry
   - Server stores in SQLite immediately
   - Background async LLM analysis begins
   - Client receives success response
   - Analysis updates entry when complete

2. **Analysis Request:**
   - Client requests text analysis
   - Server checks cache first
   - If miss, calls LLM API
   - Results cached and returned

3. **Insights Generation:**
   - Client requests insights
   - Server checks cache
   - If miss, aggregates from database
   - Results cached and returned

---

## 1. How Would You Scale This to 100K Users?

### Current Bottlenecks
- Single SQLite instance (write locks at ~10K writes/sec)
- In-memory cache (lost on server restart)
- Single server process
- LLM API rate limits

### Scaling Strategy

#### Phase 1: Vertical Scaling (0-10K users)
**Current → Better Hardware**

```
Actions:
1. Upgrade to PostgreSQL with connection pooling
2. Add Redis for distributed caching
3. Implement PM2 clustering (utilize all CPU cores)
4. Add CDN for static assets

Estimated capacity: ~10K concurrent users
```

**Implementation:**
```javascript
// PM2 ecosystem.config.js
module.exports = {
  apps: [{
    name: 'journal-api',
    script: './server.js',
    instances: 'max',  // Use all CPU cores
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production'
    }
  }]
}
```

#### Phase 2: Horizontal Scaling (10K-100K users)
**Multi-Server Architecture**

```
                    ┌─────────────┐
                    │   CDN       │
                    │  (Cloudflare)│
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │Load Balancer│
                    │  (Nginx)    │
                    └──────┬──────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   ┌────▼────┐        ┌────▼────┐       ┌────▼────┐
   │ API     │        │ API     │       │ API     │
   │ Server 1│        │ Server 2│       │ Server N│
   └────┬────┘        └────┬────┘       └────┬────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   ┌────▼────┐        ┌────▼────┐       ┌────▼────┐
   │ Redis   │        │PostgreSQL│      │  Queue  │
   │ Cluster │        │  Primary  │      │ (Bull)  │
   └─────────┘        └────┬─────┘      └────┬────┘
                           │                  │
                      ┌────▼─────┐       ┌────▼────┐
                      │PostgreSQL│       │ Worker  │
                      │ Replicas │       │  Pool   │
                      └──────────┘       └─────────┘
```

**Key Changes:**

1. **Database:**
   ```sql
   -- Partition by userId for better performance
   CREATE TABLE journal_entries (
     id BIGSERIAL,
     userId TEXT NOT NULL,
     ambience TEXT NOT NULL,
     text TEXT NOT NULL,
     emotion TEXT,
     keywords JSONB,  -- PostgreSQL native JSON
     summary TEXT,
     createdAt TIMESTAMP DEFAULT NOW()
   ) PARTITION BY HASH (userId);
   
   -- Create 8 partitions
   CREATE TABLE journal_entries_0 PARTITION OF journal_entries
     FOR VALUES WITH (MODULUS 8, REMAINDER 0);
   -- ... repeat for 1-7
   
   -- Indexes
   CREATE INDEX idx_user_created ON journal_entries (userId, createdAt DESC);
   CREATE INDEX idx_emotion ON journal_entries (emotion) WHERE emotion IS NOT NULL;
   ```

2. **Caching Layer:**
   ```javascript
   const Redis = require('ioredis');
   const redis = new Redis.Cluster([
     { host: 'redis-1', port: 6379 },
     { host: 'redis-2', port: 6379 },
     { host: 'redis-3', port: 6379 }
   ]);
   
   // Cache with automatic invalidation
   async function getCachedInsights(userId) {
     const cached = await redis.get(`insights:${userId}`);
     if (cached) return JSON.parse(cached);
     
     const insights = await generateInsights(userId);
     await redis.setex(`insights:${userId}`, 3600, JSON.stringify(insights));
     return insights;
   }
   ```

3. **Message Queue for LLM:**
   ```javascript
   const Queue = require('bull');
   const analysisQueue = new Queue('analysis', {
     redis: { host: 'redis', port: 6379 }
   });
   
   // Add to queue instead of blocking
   app.post('/api/journal', async (req, res) => {
     const entry = await saveEntry(req.body);
     
     // Queue analysis job
     await analysisQueue.add({
       entryId: entry.id,
       text: entry.text
     }, {
       attempts: 3,
       backoff: { type: 'exponential', delay: 2000 }
     });
     
     res.status(201).json(entry);
   });
   
   // Worker process
   analysisQueue.process(async (job) => {
     const { entryId, text } = job.data;
     const analysis = await analyzeWithLLM(text);
     await updateEntryAnalysis(entryId, analysis);
   });
   ```

4. **Load Balancing:**
   ```nginx
   # nginx.conf
   upstream api_servers {
     least_conn;  # Route to server with fewest connections
     server api1.internal:3001 max_fails=3 fail_timeout=30s;
     server api2.internal:3001 max_fails=3 fail_timeout=30s;
     server api3.internal:3001 max_fails=3 fail_timeout=30s;
   }
   
   server {
     listen 80;
     location /api {
       proxy_pass http://api_servers;
       proxy_http_version 1.1;
       proxy_set_header Connection "";
       proxy_set_header X-Real-IP $remote_addr;
     }
   }
   ```

#### Phase 3: Microservices (100K+ users)

```
┌─────────────────────────────────────────────────┐
│              API Gateway (Kong/Express)         │
└───┬─────────┬─────────┬─────────┬───────────┬──┘
    │         │         │         │           │
┌───▼───┐ ┌───▼───┐ ┌───▼───┐ ┌───▼─────┐ ┌──▼────┐
│Journal│ │Analysis│ │Insights│ │User Mgmt│ │Search │
│Service│ │Service │ │Service │ │Service  │ │Service│
└───┬───┘ └───┬───┘ └───┬───┘ └───┬─────┘ └───┬───┘
    │         │         │         │           │
    └─────────┴─────────┴─────────┴───────────┘
                        │
              ┌─────────▼─────────┐
              │   Event Bus       │
              │   (Kafka/RabbitMQ)│
              └───────────────────┘
```

### Estimated Costs at 100K Users

**Assumptions:**
- 50K daily active users
- 2 entries per user per day = 100K entries/day
- 30% analyze requests = 30K LLM calls/day

**Monthly Infrastructure:**
- Load balancer (AWS ALB): $30
- API servers (3x t3.medium): $100
- PostgreSQL (db.t3.large): $150
- Redis cluster (3x cache.t3.micro): $60
- Workers (2x t3.small): $40
- Total: ~$380/month + LLM costs

---

## 2. How Would You Reduce LLM Cost?

### Current Cost Analysis

**Claude 3.5 Haiku Pricing:**
- Input: $1.00 per million tokens (~750K words)
- Output: $5.00 per million tokens (~750K words)

**Average analysis:**
- Input: ~100 tokens (journal entry + prompt)
- Output: ~50 tokens (JSON response)
- Cost per analysis: ~$0.00065

**At 30K analyses/day:**
- Daily cost: $19.50
- Monthly cost: $585
- Annual cost: $7,020

### Cost Reduction Strategies

#### Strategy 1: Aggressive Caching (60% reduction)

```javascript
// Multi-layer cache
const cacheKey = crypto.createHash('sha256').update(text).digest('hex');

// Layer 1: In-memory (instant)
let analysis = memoryCache.get(cacheKey);
if (analysis) return analysis;

// Layer 2: Redis (milliseconds)
analysis = await redis.get(`analysis:${cacheKey}`);
if (analysis) {
  memoryCache.set(cacheKey, JSON.parse(analysis));
  return JSON.parse(analysis);
}

// Layer 3: Database (for repeated entries)
analysis = await db.query(
  'SELECT emotion, keywords, summary FROM analysis_cache WHERE text_hash = $1',
  [cacheKey]
);
if (analysis) {
  await redis.setex(`analysis:${cacheKey}`, 86400, JSON.stringify(analysis));
  return analysis;
}

// Only call LLM if all caches miss
analysis = await callLLM(text);

// Populate all caches
await db.query('INSERT INTO analysis_cache (text_hash, emotion, keywords, summary) VALUES ($1, $2, $3, $4)', 
  [cacheKey, analysis.emotion, analysis.keywords, analysis.summary]);
await redis.setex(`analysis:${cacheKey}`, 86400, JSON.stringify(analysis));
memoryCache.set(cacheKey, analysis);
```

**Impact:** Reduces calls from 30K to 12K/day (~$234/month)

#### Strategy 2: Batch Processing (30% reduction)

```javascript
// Collect entries and batch analyze
const batchQueue = [];
const BATCH_SIZE = 10;
const BATCH_TIMEOUT = 5000; // 5 seconds

async function queueAnalysis(text) {
  return new Promise((resolve) => {
    batchQueue.push({ text, resolve });
    
    if (batchQueue.length >= BATCH_SIZE) {
      processBatch();
    }
  });
}

async function processBatch() {
  const batch = batchQueue.splice(0, BATCH_SIZE);
  
  const prompt = `Analyze these journal entries and return a JSON array:
  ${batch.map((item, i) => `${i}: "${item.text}"`).join('\n')}
  
  Return: [{"emotion": "...", "keywords": [...], "summary": "..."}]`;
  
  const results = await callLLM(prompt);
  batch.forEach((item, i) => item.resolve(results[i]));
}

// Timeout processor
setInterval(() => {
  if (batchQueue.length > 0) processBatch();
}, BATCH_TIMEOUT);
```

**Impact:** Reduces token usage by ~30% through shared context (~$164/month)

#### Strategy 3: Tiered Analysis (70% reduction)

```javascript
// Use cheaper model for simple entries
async function smartAnalysis(text) {
  const wordCount = text.split(' ').length;
  const complexity = calculateComplexity(text);
  
  if (wordCount < 20 && complexity < 0.3) {
    // Use rule-based for simple entries (free)
    return fallbackAnalysis(text);
  }
  
  if (wordCount < 50 && complexity < 0.6) {
    // Use smaller model (cheaper)
    return await callLLM(text, { model: 'claude-3-haiku' });
  }
  
  // Use best model for complex entries
  return await callLLM(text, { model: 'claude-3-5-haiku' });
}

function calculateComplexity(text) {
  const emotionWords = ['anxious', 'depressed', 'overwhelmed', 'conflicted'];
  const hasComplexEmotions = emotionWords.some(w => text.toLowerCase().includes(w));
  const sentenceCount = text.split(/[.!?]+/).length;
  
  return (hasComplexEmotions ? 0.5 : 0) + (sentenceCount > 3 ? 0.3 : 0);
}
```

**Distribution estimate:**
- 40% simple (rule-based): $0
- 40% medium (Haiku): ~$0.0003/analysis
- 20% complex (Sonnet): ~$0.00065/analysis

**Impact:** ~$88/month (85% reduction)

#### Strategy 4: Pre-trained Fine-tuned Model

For production at scale, train a small model specifically for emotion classification:

```python
# Use a lightweight model like DistilBERT
from transformers import DistilBertForSequenceClassification

model = DistilBertForSequenceClassification.from_pretrained(
  'distilbert-base-uncased',
  num_labels=8  # calm, happy, sad, anxious, angry, peaceful, stressed, neutral
)

# Fine-tune on your dataset
# Self-hosted cost: ~$50/month for inference server
# Per-analysis cost: ~$0.000001 (1000x cheaper)
```

**Impact:** ~$3/month (99.5% reduction after initial training)

### Recommended Hybrid Approach

```javascript
async function optimizedAnalysis(text) {
  // 1. Check cache (handles 60% of requests)
  const cached = await checkAllCaches(text);
  if (cached) return cached;
  
  // 2. Simple rule-based (handles 25% of remaining)
  if (isSimple(text)) return fallbackAnalysis(text);
  
  // 3. Fine-tuned model for standard analysis (handles 10%)
  if (isStandard(text)) return await callFineTunedModel(text);
  
  // 4. LLM for complex only (handles 5%)
  return await callLLM(text);
}
```

**Final costs at 30K/day:**
- 60% cached: $0
- 25% rule-based: $0
- 10% fine-tuned: $9/month
- 5% LLM (1,500/day): $29/month
- **Total: ~$38/month (94% reduction)**

---

## 3. How Would You Cache Repeated Analysis?

### Current Implementation

```javascript
const NodeCache = require('node-cache');
const cache = new NodeCache({ stdTTL: 3600 }); // 1 hour TTL

// Cache key from text hash
const cacheKey = `analysis_${Buffer.from(text).toString('base64').slice(0, 50)}`;
const cached = cache.get(cacheKey);
if (cached) return cached;

const analysis = await analyzeWithLLM(text);
cache.set(cacheKey, analysis);
```

**Problems:**
- Cache lost on restart
- Single server only
- No eviction strategy
- Limited memory

### Production Caching Strategy

#### Layer 1: In-Memory Cache (L1)
**Purpose:** Ultra-fast access for hot data
**Technology:** Node-Cache or LRU-Cache

```javascript
const LRU = require('lru-cache');

const l1Cache = new LRU({
  max: 1000,  // Maximum 1000 items
  maxSize: 50 * 1024 * 1024,  // 50MB max
  sizeCalculation: (value) => JSON.stringify(value).length,
  ttl: 1000 * 60 * 15,  // 15 minutes
  updateAgeOnGet: true,
  updateAgeOnHas: true
});
```

#### Layer 2: Distributed Cache (L2)
**Purpose:** Shared cache across servers
**Technology:** Redis

```javascript
const Redis = require('ioredis');
const redis = new Redis({
  host: 'redis',
  port: 6379,
  maxRetriesPerRequest: 3,
  enableReadyCheck: true
});

// Set with compression for larger data
const zlib = require('zlib');

async function setCache(key, value, ttl = 3600) {
  const compressed = zlib.gzipSync(JSON.stringify(value));
  await redis.setex(key, ttl, compressed);
}

async function getCache(key) {
  const compressed = await redis.getBuffer(key);
  if (!compressed) return null;
  const decompressed = zlib.gunzipSync(compressed);
  return JSON.parse(decompressed);
}
```

#### Layer 3: Persistent Cache (L3)
**Purpose:** Long-term storage for common analyses
**Technology:** PostgreSQL

```sql
CREATE TABLE analysis_cache (
  id BIGSERIAL PRIMARY KEY,
  text_hash CHAR(64) UNIQUE NOT NULL,
  emotion TEXT NOT NULL,
  keywords JSONB NOT NULL,
  summary TEXT NOT NULL,
  hit_count INTEGER DEFAULT 1,
  last_accessed TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_text_hash ON analysis_cache(text_hash);
CREATE INDEX idx_hit_count ON analysis_cache(hit_count DESC);
```

#### Complete Caching Flow

```javascript
class AnalysisCache {
  constructor() {
    this.l1 = new LRU({ max: 1000, ttl: 900000 }); // 15 min
    this.l2 = new Redis({ host: 'redis' });
    this.db = new PostgresPool();
  }
  
  async get(text) {
    const hash = this.hashText(text);
    
    // L1: Check in-memory
    let analysis = this.l1.get(hash);
    if (analysis) {
      return { ...analysis, source: 'L1' };
    }
    
    // L2: Check Redis
    analysis = await this.getFromRedis(hash);
    if (analysis) {
      this.l1.set(hash, analysis); // Populate L1
      return { ...analysis, source: 'L2' };
    }
    
    // L3: Check database
    analysis = await this.getFromDB(hash);
    if (analysis) {
      await this.setToRedis(hash, analysis, 3600); // Populate L2
      this.l1.set(hash, analysis); // Populate L1
      return { ...analysis, source: 'L3' };
    }
    
    return null;
  }
  
  async set(text, analysis) {
    const hash = this.hashText(text);
    
    // Set in all layers
    this.l1.set(hash, analysis);
    await this.setToRedis(hash, analysis, 3600);
    await this.saveToDB(hash, analysis);
  }
  
  hashText(text) {
    return crypto.createHash('sha256')
      .update(text.toLowerCase().trim())
      .digest('hex');
  }
  
  async getFromRedis(hash) {
    const data = await this.l2.get(`analysis:${hash}`);
    return data ? JSON.parse(data) : null;
  }
  
  async setToRedis(hash, analysis, ttl) {
    await this.l2.setex(
      `analysis:${hash}`,
      ttl,
      JSON.stringify(analysis)
    );
  }
  
  async getFromDB(hash) {
    const result = await this.db.query(
      `UPDATE analysis_cache 
       SET hit_count = hit_count + 1, last_accessed = NOW()
       WHERE text_hash = $1
       RETURNING emotion, keywords, summary`,
      [hash]
    );
    return result.rows[0] || null;
  }
  
  async saveToDB(hash, analysis) {
    await this.db.query(
      `INSERT INTO analysis_cache (text_hash, emotion, keywords, summary)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (text_hash) DO UPDATE
       SET hit_count = analysis_cache.hit_count + 1,
           last_accessed = NOW()`,
      [hash, analysis.emotion, analysis.keywords, analysis.summary]
    );
  }
}
```

### Cache Invalidation Strategy

```javascript
// Invalidate user-specific caches
async function invalidateUserCache(userId) {
  // L1: Clear local cache
  const keysToDelete = [];
  for (const key of l1Cache.keys()) {
    if (key.startsWith(`entries_${userId}`) || key.startsWith(`insights_${userId}`)) {
      keysToDelete.push(key);
    }
  }
  keysToDelete.forEach(key => l1Cache.delete(key));
  
  // L2: Clear Redis cache
  const redisKeys = await redis.keys(`*${userId}*`);
  if (redisKeys.length > 0) {
    await redis.del(...redisKeys);
  }
}

// Publish invalidation to all servers
const pubsub = new Redis();
pubsub.subscribe('cache:invalidate');
pubsub.on('message', (channel, message) => {
  const { userId } = JSON.parse(message);
  invalidateUserCache(userId);
});

// When entry created
await redis.publish('cache:invalidate', JSON.stringify({ userId }));
```

### Cache Warming

```javascript
// Pre-populate cache with popular analyses
async function warmCache() {
  const popular = await db.query(`
    SELECT text_hash, emotion, keywords, summary
    FROM analysis_cache
    WHERE hit_count > 10
    ORDER BY hit_count DESC
    LIMIT 100
  `);
  
  for (const item of popular.rows) {
    await redis.setex(
      `analysis:${item.text_hash}`,
      7200, // 2 hours
      JSON.stringify({
        emotion: item.emotion,
        keywords: item.keywords,
        summary: item.summary
      })
    );
  }
  
  console.log(`Warmed cache with ${popular.rows.length} items`);
}

// Run on server start and every hour
warmCache();
setInterval(warmCache, 3600000);
```

### Cache Metrics & Monitoring

```javascript
class CacheMetrics {
  constructor() {
    this.stats = {
      l1: { hits: 0, misses: 0 },
      l2: { hits: 0, misses: 0 },
      l3: { hits: 0, misses: 0 }
    };
  }
  
  recordHit(layer) {
    this.stats[layer].hits++;
  }
  
  recordMiss(layer) {
    this.stats[layer].misses++;
  }
  
  getHitRate(layer) {
    const { hits, misses } = this.stats[layer];
    const total = hits + misses;
    return total > 0 ? (hits / total * 100).toFixed(2) : 0;
  }
  
  report() {
    return {
      l1: {
        hitRate: this.getHitRate('l1'),
        ...this.stats.l1
      },
      l2: {
        hitRate: this.getHitRate('l2'),
        ...this.stats.l2
      },
      l3: {
        hitRate: this.getHitRate('l3'),
        ...this.stats.l3
      },
      overallHitRate: (
        (this.stats.l1.hits + this.stats.l2.hits + this.stats.l3.hits) /
        (this.stats.l1.hits + this.stats.l2.hits + this.stats.l3.hits + this.stats.l3.misses) * 100
      ).toFixed(2)
    };
  }
}
```

**Expected Performance:**
- L1 hit rate: 40-50%
- L2 hit rate: 30-40%
- L3 hit rate: 10-20%
- Overall cache hit rate: 80-85%
- LLM calls reduced by 80-85%

---

## 4. How Would You Protect Sensitive Journal Data?

Journal entries contain highly sensitive personal information. Here's a comprehensive security strategy:

### Defense in Depth Strategy

```
┌────────────────────────────────────────────────┐
│  Layer 7: Monitoring & Incident Response       │
├────────────────────────────────────────────────┤
│  Layer 6: Compliance & Audit Logging          │
├────────────────────────────────────────────────┤
│  Layer 5: Application Security                 │
├────────────────────────────────────────────────┤
│  Layer 4: Data Encryption                      │
├────────────────────────────────────────────────┤
│  Layer 3: Authentication & Authorization       │
├────────────────────────────────────────────────┤
│  Layer 2: Network Security                     │
├────────────────────────────────────────────────┤
│  Layer 1: Infrastructure Security              │
└────────────────────────────────────────────────┘
```

### Layer 1: Infrastructure Security

```yaml
# AWS Security Groups (example)
SecurityGroup:
  Type: AWS::EC2::SecurityGroup
  Properties:
    GroupDescription: API Server
    SecurityGroupIngress:
      - IpProtocol: tcp
        FromPort: 443
        ToPort: 443
        SourceSecurityGroupId: !Ref LoadBalancerSG
      # No direct SSH access - use AWS Systems Manager
    SecurityGroupEgress:
      - IpProtocol: tcp
        FromPort: 5432
        ToPort: 5432
        DestinationSecurityGroupId: !Ref DatabaseSG
```

### Layer 2: Network Security

```javascript
// HTTPS only
const https = require('https');
const fs = require('fs');

const options = {
  key: fs.readFileSync('/path/to/private-key.pem'),
  cert: fs.readFileSync('/path/to/certificate.pem'),
  minVersion: 'TLSv1.3',  // Require TLS 1.3
  cipherSuites: [
    'TLS_AES_256_GCM_SHA384',
    'TLS_CHACHA20_POLY1305_SHA256'
  ]
};

https.createServer(options, app).listen(443);

// HSTS headers
app.use((req, res, next) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  next();
});
```

### Layer 3: Authentication & Authorization

```javascript
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');

// User authentication
async function authenticateUser(email, password) {
  const user = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) throw new Error('Invalid credentials');
  
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw new Error('Invalid credentials');
  
  const token = jwt.sign(
    { userId: user.id, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '24h', algorithm: 'HS256' }
  );
  
  return { token, user: { id: user.id, email: user.email } };
}

// Middleware
function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// Authorization - users can only access their own data
function requireOwnership(req, res, next) {
  const { userId } = req.params;
  if (userId !== req.user.userId) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

// Apply to routes
app.use('/api/journal', requireAuth);
app.get('/api/journal/:userId', requireOwnership, getEntries);
```

### Layer 4: Data Encryption

#### Encryption at Rest

```javascript
const crypto = require('crypto');

class EncryptionService {
  constructor() {
    // Use AWS KMS or similar for production
    this.algorithm = 'aes-256-gcm';
    this.keyDerivation = 'pbkdf2';
  }
  
  // Derive encryption key from master key
  deriveKey(masterKey, salt) {
    return crypto.pbkdf2Sync(masterKey, salt, 100000, 32, 'sha256');
  }
  
  // Encrypt journal entry text
  encrypt(text, userId) {
    const salt = crypto.randomBytes(16);
    const key = this.deriveKey(process.env.MASTER_KEY, salt);
    const iv = crypto.randomBytes(12);
    
    const cipher = crypto.createCipheriv(this.algorithm, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag();
    
    // Store: salt + iv + authTag + encrypted
    return Buffer.concat([
      salt,
      iv,
      authTag,
      Buffer.from(encrypted, 'hex')
    ]).toString('base64');
  }
  
  // Decrypt journal entry text
  decrypt(encryptedData, userId) {
    const buffer = Buffer.from(encryptedData, 'base64');
    
    const salt = buffer.slice(0, 16);
    const iv = buffer.slice(16, 28);
    const authTag = buffer.slice(28, 44);
    const encrypted = buffer.slice(44);
    
    const key = this.deriveKey(process.env.MASTER_KEY, salt);
    
    const decipher = crypto.createDecipheriv(this.algorithm, key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted, null, 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  }
}

const encryption = new EncryptionService();

// Store encrypted
app.post('/api/journal', requireAuth, async (req, res) => {
  const { text, ambience } = req.body;
  const encryptedText = encryption.encrypt(text, req.user.userId);
  
  await db.query(
    'INSERT INTO journal_entries (userId, ambience, text_encrypted) VALUES ($1, $2, $3)',
    [req.user.userId, ambience, encryptedText]
  );
});

// Retrieve and decrypt
app.get('/api/journal/:userId', requireAuth, requireOwnership, async (req, res) => {
  const entries = await db.query(
    'SELECT id, ambience, text_encrypted, createdAt FROM journal_entries WHERE userId = $1',
    [req.user.userId]
  );
  
  const decrypted = entries.rows.map(entry => ({
    ...entry,
    text: encryption.decrypt(entry.text_encrypted, req.user.userId)
  }));
  
  res.json(decrypted);
});
```

#### Encryption in Transit

```nginx
# Nginx SSL configuration
server {
  listen 443 ssl http2;
  
  ssl_certificate /path/to/cert.pem;
  ssl_certificate_key /path/to/key.pem;
  
  # Modern SSL configuration
  ssl_protocols TLSv1.3;
  ssl_prefer_server_ciphers on;
  ssl_ciphers ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;
  
  # OCSP Stapling
  ssl_stapling on;
  ssl_stapling_verify on;
  
  # Security headers
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
  add_header X-Frame-Options "DENY" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header X-XSS-Protection "1; mode=block" always;
}
```

### Layer 5: Application Security

```javascript
// Input validation
const { body, validationResult } = require('express-validator');

app.post('/api/journal',
  requireAuth,
  [
    body('text')
      .trim()
      .isLength({ min: 1, max: 10000 })
      .escape(), // Prevent XSS
    body('ambience')
      .isIn(['forest', 'ocean', 'mountain'])
  ],
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  createEntry
);

// SQL Injection prevention (parameterized queries)
// Good:
db.query('SELECT * FROM entries WHERE userId = $1', [userId]);

// Bad (never do this):
// db.query(`SELECT * FROM entries WHERE userId = '${userId}'`);

// Rate limiting per user
const userLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  keyGenerator: (req) => req.user.userId,
  message: 'Too many requests from this account'
});

app.use('/api/journal', requireAuth, userLimiter);

// CSRF protection
const csrf = require('csurf');
app.use(csrf({ cookie: true }));
```

### Layer 6: Compliance & Audit Logging

```javascript
// Audit log schema
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  userId TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  ip_address INET,
  user_agent TEXT,
  success BOOLEAN,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

// Audit logging middleware
async function auditLog(req, res, next) {
  const originalJson = res.json;
  
  res.json = function(data) {
    // Log after response
    setImmediate(async () => {
      await db.query(`
        INSERT INTO audit_logs (userId, action, resource, ip_address, user_agent, success, metadata)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [
        req.user?.userId || 'anonymous',
        req.method,
        req.path,
        req.ip,
        req.get('user-agent'),
        res.statusCode < 400,
        JSON.stringify({
          statusCode: res.statusCode,
          params: req.params,
          query: req.query
          // Note: Never log request body (contains sensitive data)
        })
      ]);
    });
    
    originalJson.call(this, data);
  };
  
  next();
}

app.use(auditLog);
```

### Layer 7: Monitoring & Incident Response

```javascript
// Security monitoring
const winston = require('winston');

const securityLogger = winston.createLogger({
  level: 'warn',
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: 'security.log' }),
    new winston.transports.Console()
  ]
});

// Detect suspicious activity
function detectAnomalies(req, res, next) {
  // Multiple failed auth attempts
  // Unusual access patterns
  // Data exfiltration attempts
  
  if (suspiciousActivity) {
    securityLogger.warn('Suspicious activity detected', {
      userId: req.user?.userId,
      ip: req.ip,
      action: req.method + ' ' + req.path,
      reason: 'Multiple failed attempts'
    });
    
    // Alert security team
    alertSecurityTeam({
      severity: 'high',
      userId: req.user?.userId,
      ip: req.ip
    });
  }
  
  next();
}
```

### GDPR Compliance

```javascript
// Right to access
app.get('/api/user/data-export', requireAuth, async (req, res) => {
  const userData = await db.query(`
    SELECT 
      je.id, je.text, je.ambience, je.createdAt,
      al.action, al.created_at as log_time
    FROM journal_entries je
    LEFT JOIN audit_logs al ON al.userId = je.userId
    WHERE je.userId = $1
    ORDER BY je.createdAt DESC
  `, [req.user.userId]);
  
  res.json({
    user: req.user,
    entries: userData.rows,
    exportDate: new Date().toISOString()
  });
});

// Right to be forgotten
app.delete('/api/user/delete-account', requireAuth, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    await client.query('BEGIN');
    
    // Anonymize audit logs (can't delete for compliance)
    await client.query(
      `UPDATE audit_logs 
       SET userId = 'deleted-user', metadata = '{}'::jsonb 
       WHERE userId = $1`,
      [req.user.userId]
    );
    
    // Delete personal data
    await client.query('DELETE FROM journal_entries WHERE userId = $1', [req.user.userId]);
    await client.query('DELETE FROM users WHERE id = $1', [req.user.userId]);
    
    await client.query('COMMIT');
    
    res.json({ message: 'Account deleted successfully' });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});
```

### Security Checklist

- [x] HTTPS/TLS 1.3 only
- [x] JWT authentication with secure token storage
- [x] Authorization checks (users can only access their own data)
- [x] Data encryption at rest (AES-256-GCM)
- [x] Data encryption in transit (TLS 1.3)
- [x] Input validation and sanitization
- [x] SQL injection prevention (parameterized queries)
- [x] XSS prevention (input escaping)
- [x] CSRF protection
- [x] Rate limiting (API and per-user)
- [x] Audit logging
- [x] Security monitoring
- [x] GDPR compliance (right to access, right to be forgotten)
- [x] Secure password hashing (bcrypt with high cost factor)
- [x] Security headers (HSTS, X-Frame-Options, etc.)
- [x] Infrastructure security (security groups, network isolation)

---

## Current Architecture

### Technology Choices Explained

#### Why SQLite?
- ✅ Zero configuration, embedded database
- ✅ Perfect for assignments and prototypes
- ✅ ACID compliant
- ✅ Fast for read-heavy workloads
- ⚠️ Single writer limitation
- 📈 Upgrade path: PostgreSQL for production

#### Why Node.js + Express?
- ✅ JavaScript full-stack (shared skills)
- ✅ Large ecosystem (npm)
- ✅ Async I/O perfect for API calls
- ✅ Easy to scale with clustering
- ✅ Fast development

#### Why React?
- ✅ Component-based architecture
- ✅ Large community and resources
- ✅ Easy state management for this use case
- ✅ Proven technology

#### Why Claude API?
- ✅ State-of-the-art emotion understanding
- ✅ Structured output support
- ✅ Cost-effective (Haiku model)
- ✅ Built-in safety features
- ✅ Easy to integrate

### Performance Characteristics

**Current limits (single server):**
- Concurrent users: ~1,000
- Requests per second: ~100
- Database writes: ~100/sec
- LLM analyses: ~10/sec (API limit dependent)

**Bottlenecks:**
1. SQLite write locks
2. Single-threaded Node.js (without clustering)
3. LLM API rate limits
4. In-memory cache size

---

## Deployment Recommendations

### Development
- Single server
- SQLite database
- In-memory cache
- Current architecture ✅

### Small Production (< 10K users)
- Single server with PM2 clustering
- PostgreSQL
- Redis cache
- Load balancer (Nginx)
- Managed hosting (Heroku/Render)

### Medium Production (10K - 100K users)
- Multiple API servers
- PostgreSQL with read replicas
- Redis cluster
- Message queue for LLM
- CDN for static assets
- Monitoring (Datadog/New Relic)

### Large Production (100K+ users)
- Microservices architecture
- Kubernetes orchestration
- Distributed database (Postgres with Citus)
- Event-driven architecture (Kafka)
- Multiple regions
- Advanced monitoring and alerting

---

## Conclusion

This architecture document provides a clear path from the current implementation to a production-ready system capable of serving 100K+ users while maintaining security, performance, and cost-effectiveness.

**Key Takeaways:**
1. **Scaling:** Horizontal scaling with load balancing and database partitioning
2. **Cost Reduction:** Multi-layer caching + tiered analysis reduces LLM costs by 85-99%
3. **Caching:** 3-layer cache (L1/L2/L3) achieves 80-85% hit rate
4. **Security:** Defense in depth with encryption, authentication, and audit logging

The current implementation demonstrates these principles at a smaller scale, making it easy to understand and extend to production requirements.
