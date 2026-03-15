# 📡 API Documentation

Complete API reference for the ArvyaX Journal System.

## Base URL

```
http://localhost:3001/api
```

## Authentication

Currently, no authentication is required (for assignment purposes). In production, all endpoints would require JWT authentication.

## Rate Limiting

All API endpoints are rate-limited to **100 requests per 15 minutes per IP address**.

Response when rate limit exceeded:
```json
{
  "error": "Too many requests, please try again later."
}
```

## Endpoints

### 1. Health Check

Check if the API is running and database is connected.

**Endpoint:** `GET /api/health`

**Response:** `200 OK`
```json
{
  "status": "ok",
  "database": "connected",
  "cache": {
    "keys": 5,
    "hits": 10,
    "misses": 2,
    "ksize": 12,
    "vsize": 1024
  }
}
```

**Example:**
```bash
curl http://localhost:3001/api/health
```

---

### 2. Create Journal Entry

Create a new journal entry for a user.

**Endpoint:** `POST /api/journal`

**Headers:**
```
Content-Type: application/json
```

**Request Body:**
```json
{
  "userId": "string (required)",
  "ambience": "string (required, one of: forest, ocean, mountain)",
  "text": "string (required, 1-10000 characters)"
}
```

**Response:** `201 Created`
```json
{
  "id": 1,
  "userId": "123",
  "ambience": "forest",
  "text": "I felt calm today after listening to the rain.",
  "message": "Journal entry created successfully"
}
```

**Error Responses:**

`400 Bad Request` - Missing or invalid fields
```json
{
  "error": "Missing required fields: userId, ambience, text"
}
```

`500 Internal Server Error` - Server error
```json
{
  "error": "Internal server error"
}
```

**Example:**
```bash
curl -X POST http://localhost:3001/api/journal \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-123",
    "ambience": "forest",
    "text": "I felt calm today after listening to the rain."
  }'
```

**Notes:**
- Entry is saved immediately
- Emotion analysis happens asynchronously in the background
- Analysis results are added to the entry within 1-3 seconds

---

### 3. Get User Entries

Retrieve all journal entries for a specific user.

**Endpoint:** `GET /api/journal/:userId`

**URL Parameters:**
- `userId` (required) - The user ID to fetch entries for

**Response:** `200 OK`
```json
[
  {
    "id": 1,
    "userId": "123",
    "ambience": "forest",
    "text": "I felt calm today after listening to the rain.",
    "emotion": "calm",
    "keywords": ["rain", "nature", "peace"],
    "summary": "User experienced relaxation during the forest session",
    "createdAt": "2024-03-13T10:30:00.000Z"
  },
  {
    "id": 2,
    "userId": "123",
    "ambience": "ocean",
    "text": "The waves were so soothing.",
    "emotion": "peaceful",
    "keywords": ["waves", "soothing", "ocean"],
    "summary": "User felt peaceful during the ocean session",
    "createdAt": "2024-03-12T14:20:00.000Z"
  }
]
```

**Empty Response:** `200 OK`
```json
[]
```

**Example:**
```bash
curl http://localhost:3001/api/journal/user-123
```

**Notes:**
- Returns entries in reverse chronological order (newest first)
- Cached for 1 hour
- If an entry hasn't been analyzed yet, `emotion`, `keywords`, and `summary` will be `null`

---

### 4. Analyze Text with LLM

Analyze any text for emotional content using the LLM.

**Endpoint:** `POST /api/journal/analyze`

**Headers:**
```
Content-Type: application/json
```

**Request Body:**
```json
{
  "text": "string (required, 1-10000 characters)"
}
```

**Response:** `200 OK`
```json
{
  "emotion": "calm",
  "keywords": ["rain", "nature", "peace"],
  "summary": "User experienced relaxation during the forest session",
  "cached": false
}
```

**With Cache Hit:**
```json
{
  "emotion": "calm",
  "keywords": ["rain", "nature", "peace"],
  "summary": "User experienced relaxation during the forest session",
  "cached": true
}
```

**Error Responses:**

`400 Bad Request` - Missing text
```json
{
  "error": "Missing required field: text"
}
```

`500 Internal Server Error` - Analysis failed
```json
{
  "error": "Internal server error"
}
```

**Example:**
```bash
curl -X POST http://localhost:3001/api/journal/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "text": "I felt anxious during the mountain hike but gradually calmed down."
  }'
```

**Notes:**
- Results are cached based on text hash
- Cache TTL: 1 hour
- Falls back to rule-based analysis if LLM is unavailable
- Uses Claude 3.5 Haiku model for analysis

**Emotion Values:**
The LLM can return any emotion, but common ones include:
- calm
- happy
- sad
- anxious
- angry
- peaceful
- stressed
- neutral
- excited
- relaxed

---

### 5. Get User Insights

Get aggregated insights and statistics for a user's journal entries.

**Endpoint:** `GET /api/journal/insights/:userId`

**URL Parameters:**
- `userId` (required) - The user ID to fetch insights for

**Response:** `200 OK`
```json
{
  "totalEntries": 8,
  "topEmotion": "calm",
  "mostUsedAmbience": "forest",
  "recentKeywords": ["focus", "nature", "rain", "peace", "relax"]
}
```

**No Entries Response:** `200 OK`
```json
{
  "totalEntries": 0,
  "topEmotion": "unknown",
  "mostUsedAmbience": "unknown",
  "recentKeywords": []
}
```

**Example:**
```bash
curl http://localhost:3001/api/journal/insights/user-123
```

**Notes:**
- Cached for 1 hour
- Cache automatically invalidated when new entry is created
- `topEmotion` is the most frequently occurring emotion across all entries
- `mostUsedAmbience` is the ambience type used most often
- `recentKeywords` includes up to 5 unique keywords from the last 10 entries

**Field Descriptions:**

| Field | Type | Description |
|-------|------|-------------|
| `totalEntries` | number | Total number of journal entries |
| `topEmotion` | string | Most common emotion across all entries |
| `mostUsedAmbience` | string | Most frequently used ambience type |
| `recentKeywords` | string[] | Top 5 keywords from recent entries |

---

## Data Models

### Journal Entry

```typescript
interface JournalEntry {
  id: number;              // Auto-incremented ID
  userId: string;          // User identifier
  ambience: 'forest' | 'ocean' | 'mountain';
  text: string;            // Journal entry text (1-10000 chars)
  emotion: string | null;  // Detected emotion (set after analysis)
  keywords: string[] | null; // Extracted keywords (set after analysis)
  summary: string | null;  // Summary (set after analysis)
  createdAt: string;       // ISO 8601 timestamp
}
```

### Analysis Result

```typescript
interface AnalysisResult {
  emotion: string;         // Primary emotion detected
  keywords: string[];      // 3-5 relevant keywords
  summary: string;         // One-sentence summary
  cached?: boolean;        // Whether result came from cache
}
```

### Insights

```typescript
interface Insights {
  totalEntries: number;    // Count of all entries
  topEmotion: string;      // Most common emotion
  mostUsedAmbience: string; // Most common ambience
  recentKeywords: string[]; // Top 5 recent keywords
}
```

## Error Handling

All endpoints follow consistent error response format:

```json
{
  "error": "Error message here"
}
```

**Common HTTP Status Codes:**

| Code | Meaning | When Used |
|------|---------|-----------|
| 200 | OK | Successful GET request |
| 201 | Created | Successful POST creating new resource |
| 400 | Bad Request | Missing or invalid request parameters |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Internal Server Error | Server-side error |

## Response Times

**Typical response times:**

| Endpoint | Without Cache | With Cache | Notes |
|----------|---------------|------------|-------|
| GET /api/health | 1-5ms | N/A | No caching |
| POST /api/journal | 10-50ms | N/A | Background analysis |
| GET /api/journal/:userId | 50-100ms | 1-5ms | Cached for 1 hour |
| POST /api/journal/analyze | 1-3s | 1-5ms | LLM call vs cache |
| GET /api/journal/insights/:userId | 20-100ms | 1-5ms | Cached for 1 hour |

## Caching

The API implements intelligent caching to reduce latency and LLM costs:

**Cache Strategy:**

1. **User Entries Cache**
   - Key: `entries_{userId}`
   - TTL: 1 hour
   - Invalidated on: New entry creation

2. **Analysis Results Cache**
   - Key: Hash of input text
   - TTL: 1 hour
   - Invalidated on: Never (text-based)

3. **Insights Cache**
   - Key: `insights_{userId}`
   - TTL: 1 hour
   - Invalidated on: New entry creation

**Cache Headers:**

Cached responses may include a `cached: true` field in the response body.

## LLM Integration

### Model Used
- **Model:** Claude 3.5 Haiku (claude-3-5-haiku-20241022)
- **Provider:** Anthropic
- **Mode:** API calls via HTTPS

### Prompt Structure

The LLM receives prompts in this format:

```
Analyze the emotional content of this journal entry and provide a structured response.

Journal Entry: "{user_text}"

Respond ONLY with a JSON object in this exact format (no markdown, no backticks):
{
  "emotion": "single word emotion like calm, anxious, happy, sad, peaceful, stressed, etc.",
  "keywords": ["3-5 relevant keywords from the text"],
  "summary": "One sentence summary of the user's experience"
}
```

### Fallback Behavior

If LLM is unavailable (no API key or API error), the system uses rule-based analysis:

1. Pattern matching for emotion words
2. Word frequency for keywords
3. Template-based summary generation

## Best Practices

### Creating Entries
- Keep text between 10-1000 words for best analysis
- Use descriptive language about feelings
- Be specific about the experience

### Querying Data
- Use pagination in production (not implemented in assignment)
- Cache results on client side when appropriate
- Avoid polling - use reasonable refresh intervals

### Rate Limiting
- Implement backoff strategy if you hit rate limits
- Batch operations when possible
- Use caching to reduce API calls

## Example Workflows

### Complete User Journey

```bash
# 1. Create first entry
curl -X POST http://localhost:3001/api/journal \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "alice",
    "ambience": "forest",
    "text": "The forest was incredibly peaceful today."
  }'

# 2. Wait 2 seconds for analysis
sleep 2

# 3. Get all entries (now with analysis)
curl http://localhost:3001/api/journal/alice

# 4. Create another entry
curl -X POST http://localhost:3001/api/journal \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "alice",
    "ambience": "ocean",
    "text": "Feeling anxious but the waves helped me relax."
  }'

# 5. Get insights
curl http://localhost:3001/api/journal/insights/alice
```

### Testing Analysis

```bash
# Test different emotional states
curl -X POST http://localhost:3001/api/journal/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "I am feeling overwhelmed and stressed."}'

curl -X POST http://localhost:3001/api/journal/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "Today was amazing, I feel so happy and alive!"}'

curl -X POST http://localhost:3001/api/journal/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "The meditation helped me find inner peace."}'
```

## WebSocket Support

Not implemented in current version. For real-time analysis updates, clients should poll or implement server-sent events.

## Future Enhancements

Potential additions not in current scope:
- User authentication (JWT)
- Entry editing/deletion
- Image attachment support
- Export to PDF
- Email digests
- Mood trends visualization
- Entry search
- Tags and categories

---

**API Version:** 1.0.0  
**Last Updated:** March 2024  
**Contact:** See README.md for support
