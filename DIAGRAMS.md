# System Architecture Diagrams

## Current Architecture (Assignment Implementation)

```
┌─────────────────────────────────────────────────────────────────────┐
│                         User's Browser                              │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────┐    │
│  │              React Frontend (Port 3000)                    │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐   │    │
│  │  │   Write     │  │   View      │  │    Insights     │   │    │
│  │  │   Entry     │  │  Entries    │  │    Dashboard    │   │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘   │    │
│  └───────────────────────┬───────────────────────────────────┘    │
│                          │ HTTP/Fetch API                          │
└──────────────────────────┼─────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────────────┐
│             Express.js Server (Node.js - Port 3001)                 │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐ │
│  │                   Middleware Layer                           │ │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐            │ │
│  │  │    CORS    │  │Rate Limiter│  │   Parser   │            │ │
│  │  │  Enabled   │  │ 100/15min  │  │    JSON    │            │ │
│  │  └────────────┘  └────────────┘  └────────────┘            │ │
│  └──────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐ │
│  │                      API Routes                              │ │
│  │                                                              │ │
│  │  POST   /api/journal             → Create Entry             │ │
│  │  GET    /api/journal/:userId     → Get Entries              │ │
│  │  POST   /api/journal/analyze     → Analyze Text             │ │
│  │  GET    /api/journal/insights/:userId → Get Insights        │ │
│  │  GET    /api/health              → Health Check             │ │
│  │                                                              │ │
│  └────────────┬─────────────┬───────────────┬──────────────────┘ │
│               │             │               │                     │
└───────────────┼─────────────┼───────────────┼─────────────────────┘
                │             │               │
       ┌────────▼──────┐  ┌──▼──────────┐   │
       │  Node-Cache   │  │   SQLite    │   │
       │  (In-Memory)  │  │  Database   │   │
       │               │  │             │   │
       │  • Analysis   │  │ journal_    │   │
       │  • Entries    │  │ entries     │   │
       │  • Insights   │  │ table       │   │
       │  TTL: 1 hour  │  │             │   │
       └───────────────┘  └─────────────┘   │
                                             │
                    ┌────────────────────────▼─────────────┐
                    │    Anthropic Claude API (HTTPS)      │
                    │                                      │
                    │  Model: claude-3-5-haiku-20241022   │
                    │  Input: Journal text + Prompt       │
                    │  Output: JSON (emotion/keywords)    │
                    │                                      │
                    │  ┌────────────────────────────┐     │
                    │  │  Fallback: Rule-based      │     │
                    │  │  analysis if API unavail.  │     │
                    │  └────────────────────────────┘     │
                    └──────────────────────────────────────┘
```

## Data Flow - Creating a Journal Entry

```
┌──────────┐
│  User    │
└────┬─────┘
     │
     │ 1. Fills form (userId, ambience, text)
     │ 2. Clicks "Save Entry"
     ▼
┌─────────────────┐
│ React Frontend  │
└────┬────────────┘
     │
     │ 3. POST /api/journal
     │    { userId, ambience, text }
     ▼
┌─────────────────────────────────────┐
│  Express Server                     │
│                                     │
│  4. Validate input                  │
│  5. Insert into SQLite              │
│     ┌──────────────────┐            │
│     │ INSERT INTO      │            │
│     │ journal_entries  │            │
│     └──────────────────┘            │
│                                     │
│  6. Return 201 Created immediately  │
│     { id, userId, ambience, text }  │
│                                     │
│  7. Queue background task:          │
│     ┌──────────────────┐            │
│     │ Async LLM        │            │
│     │ Analysis         │            │
│     └──────┬───────────┘            │
│            │                        │
└────────────┼────────────────────────┘
             │
             │ 8. Call Claude API
             ▼
┌─────────────────────────────┐
│  Anthropic Claude API       │
│                             │
│  9. Analyze text            │
│  10. Return JSON:           │
│      {                      │
│        emotion: "calm",     │
│        keywords: [...],     │
│        summary: "..."       │
│      }                      │
└──────────┬──────────────────┘
           │
           │ 11. Update entry
           ▼
┌─────────────────────────────┐
│  SQLite Database            │
│                             │
│  UPDATE journal_entries     │
│  SET emotion = 'calm',      │
│      keywords = '[...]',    │
│      summary = '...'        │
│  WHERE id = ?               │
│                             │
│  12. Invalidate cache       │
└─────────────────────────────┘
```

## Caching Strategy

```
Request: GET /api/journal/user-123
                    │
                    ▼
        ┌───────────────────────┐
        │  Check L1 Cache       │
        │  (Node-Cache)         │
        │  Key: entries_user-123│
        └───────┬───────────────┘
                │
        ┌───────▼───────┐
        │  Cache Hit?   │
        └───┬───────┬───┘
            │       │
         YES│       │NO
            │       │
            ▼       ▼
    ┌────────┐  ┌─────────────────┐
    │ Return │  │ Query Database  │
    │  Data  │  │                 │
    │ (fast) │  │ SELECT * FROM   │
    └────────┘  │ journal_entries │
                │ WHERE userId=?  │
                └────────┬────────┘
                         │
                         ▼
                ┌─────────────────┐
                │  Store in Cache │
                │  TTL: 1 hour    │
                └────────┬────────┘
                         │
                         ▼
                    ┌────────┐
                    │ Return │
                    │  Data  │
                    └────────┘

Cache Invalidation:
  - New entry created → Delete cache for that userId
  - Cache TTL expires → Automatic removal after 1 hour
  - Server restart → All cache lost (in-memory only)
```

## Analysis Caching Flow

```
Request: POST /api/journal/analyze
         { text: "I feel calm" }
                    │
                    ▼
        ┌───────────────────────┐
        │  Generate Text Hash   │
        │  SHA-256 of text      │
        │  Key: analysis_abc123 │
        └───────┬───────────────┘
                │
                ▼
        ┌───────────────────────┐
        │  Check Cache          │
        └───────┬───────────────┘
                │
        ┌───────▼───────┐
        │  Cache Hit?   │
        └───┬───────┬───┘
            │       │
         YES│       │NO
            │       │
            ▼       ▼
    ┌────────────┐  ┌─────────────────┐
    │ Return     │  │ Call LLM API    │
    │ Cached     │  │ (1-3 seconds)   │
    │ Result     │  └────────┬────────┘
    │ (instant)  │           │
    └────────────┘           ▼
                    ┌─────────────────┐
                    │  Store Result   │
                    │  in Cache       │
                    │  TTL: 1 hour    │
                    └────────┬────────┘
                             │
                             ▼
                        ┌────────┐
                        │ Return │
                        │ Result │
                        └────────┘

Benefits:
  ✓ Identical text = instant results
  ✓ Saves LLM API calls = reduces cost
  ✓ Improves response time: 3s → 5ms
```

## Database Schema

```
┌─────────────────────────────────────────────────┐
│            journal_entries                      │
├─────────────────────────────────────────────────┤
│  id            INTEGER PRIMARY KEY AUTO_INC     │
│  userId        TEXT NOT NULL                    │
│  ambience      TEXT NOT NULL                    │
│  text          TEXT NOT NULL                    │
│  emotion       TEXT                             │
│  keywords      TEXT (JSON array)                │
│  summary       TEXT                             │
│  createdAt     DATETIME DEFAULT CURRENT         │
├─────────────────────────────────────────────────┤
│  Indexes:                                       │
│  • PRIMARY KEY (id)                             │
│  • INDEX idx_userId (userId)                    │
│  • INDEX idx_createdAt (createdAt)              │
└─────────────────────────────────────────────────┘

Example Row:
┌────┬─────────┬──────────┬──────────────┬────────┬─────────────┬─────────────┬────────────┐
│ id │ userId  │ ambience │     text     │emotion │  keywords   │   summary   │ createdAt  │
├────┼─────────┼──────────┼──────────────┼────────┼─────────────┼─────────────┼────────────┤
│  1 │  alice  │  forest  │ "I felt..."  │  calm  │["rain",... ]│ "User exp..│ 2024-03-13 │
└────┴─────────┴──────────┴──────────────┴────────┴─────────────┴─────────────┴────────────┘
```

## Error Handling Flow

```
Client Request
      │
      ▼
┌──────────────────┐
│ Express Server   │
│                  │
│ Try {            │
│   Validate input │──── Fail ──→ 400 Bad Request
│   Process        │              { error: "..." }
│   Return result  │
│ }                │
│ Catch {          │
│   Log error      │──── Error ──→ 500 Internal Error
│   Return error   │              { error: "..." }
│ }                │
└──────────────────┘
      │
      ▼
 Rate Limiter ──── Exceeded ──→ 429 Too Many Requests
      │                          { error: "..." }
      │
      ▼
   Success
      │
      ▼
  200/201 OK
```

## Deployment Architecture (Docker)

```
┌─────────────────────────────────────────────┐
│          Docker Container                   │
│                                             │
│  ┌───────────────────────────────────────┐ │
│  │  Node.js 18 (Alpine Linux)            │ │
│  │                                       │ │
│  │  ┌─────────────────────────────────┐ │ │
│  │  │  Express Server (Port 3001)     │ │ │
│  │  │                                 │ │ │
│  │  │  • API Routes                   │ │ │
│  │  │  • Middleware                   │ │ │
│  │  │  • Business Logic               │ │ │
│  │  └─────────────────────────────────┘ │ │
│  │                                       │ │
│  │  ┌─────────────────────────────────┐ │ │
│  │  │  Static Files (React Build)     │ │ │
│  │  │  Served from /client/build      │ │ │
│  │  └─────────────────────────────────┘ │ │
│  └───────────────────────────────────────┘ │
│                                             │
│  ┌───────────────────────────────────────┐ │
│  │  Volumes (Persistent Storage)         │ │
│  │  /app/data → ./data (host)            │ │
│  │    • journal.db                       │ │
│  └───────────────────────────────────────┘ │
└──────────────────┬──────────────────────────┘
                   │
                   │ Port Mapping
                   │ 3001:3001
                   ▼
        ┌──────────────────────┐
        │   Host Machine       │
        │   localhost:3001     │
        └──────────────────────┘
```

## Scaling Architecture (Production - 100K Users)

```
                        Internet
                            │
                            ▼
                ┌───────────────────┐
                │   Load Balancer   │
                │    (Nginx/ALB)    │
                └─────────┬─────────┘
                          │
        ┌─────────────────┼─────────────────┐
        │                 │                 │
        ▼                 ▼                 ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│ API Server 1 │  │ API Server 2 │  │ API Server 3 │
│  (Node.js)   │  │  (Node.js)   │  │  (Node.js)   │
└──────┬───────┘  └──────┬───────┘  └──────┬───────┘
       │                 │                 │
       └─────────────────┼─────────────────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
        ▼                ▼                ▼
┌──────────────┐  ┌─────────────┐  ┌──────────────┐
│ Redis Cluster│  │ PostgreSQL  │  │Message Queue │
│  (Caching)   │  │  (Primary)  │  │   (Bull)     │
└──────────────┘  └──────┬──────┘  └──────┬───────┘
                         │                │
                         ▼                ▼
                  ┌─────────────┐  ┌──────────────┐
                  │ PostgreSQL  │  │   Workers    │
                  │  (Replica)  │  │ (LLM calls)  │
                  └─────────────┘  └──────────────┘
```

---

These diagrams represent the complete system architecture at different scales,
from the current assignment implementation to a production-ready system
capable of serving 100K+ users.
