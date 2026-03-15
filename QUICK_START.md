# ⚡ Quick Start Guide

Get the ArvyaX Journal System running in under 5 minutes!

## Prerequisites

- Node.js 16+ installed ([download here](https://nodejs.org/))
- 5 minutes of your time ⏱️

## Installation & Running

### Method 1: Automatic (Recommended)

```bash
# 1. Navigate to project folder
cd journal-system

# 2. Run the start script
./start.sh
```

The script will:
- ✅ Install all dependencies
- ✅ Set up environment
- ✅ Run tests (optional)
- ✅ Start both servers

Access the app at: **http://localhost:3000**

### Method 2: Manual

```bash
# 1. Install backend dependencies
npm install

# 2. Install frontend dependencies
cd client
npm install
cd ..

# 3. Create environment file (optional)
cp .env.example .env

# 4. Start backend (Terminal 1)
npm start

# 5. Start frontend (Terminal 2)
cd client
npm start
```

## First Steps

1. **Open your browser** to http://localhost:3000
2. **Write your first entry:**
   - Select an ambience (Forest, Ocean, or Mountain)
   - Write about your feelings
   - Click "Analyze" to see emotion analysis
   - Click "Save Entry" to store it
3. **View insights** in the dashboard below
4. **See your entries** in the list at the bottom

## Optional: Add API Key

For better emotion analysis using Claude AI:

1. Get a free API key from https://console.anthropic.com/
2. Open `.env` file
3. Add: `ANTHROPIC_API_KEY=your_key_here`
4. Restart the server

**Note:** The system works without an API key using fallback analysis!

## Testing

Run the automated test suite:

```bash
# Make sure backend is running first
npm start

# In another terminal
node test-api.js
```

## Using Docker

If you prefer Docker:

```bash
docker-compose up -d
```

Access at: **http://localhost:3001**

## Troubleshooting

### Port already in use
```bash
# Kill process on port 3001
lsof -ti:3001 | xargs kill -9

# Or change the PORT in .env
```

### Cannot find module
```bash
npm install
cd client && npm install
```

### LLM errors
- The system will automatically use fallback analysis
- Check your API key if you added one
- System works fine without API key!

## What to Try

1. ✍️ Create multiple entries with different moods
2. 🔍 Analyze text before saving
3. 📊 Watch your insights update
4. 🎯 Try different ambiences
5. 📱 Test the responsive design

## Next Steps

- Read **README.md** for full documentation
- Check **API.md** for endpoint details
- Review **ARCHITECTURE.md** for technical deep-dive
- See **DEPLOYMENT.md** for cloud deployment

## Quick Reference

| Service | URL | Purpose |
|---------|-----|---------|
| Frontend | http://localhost:3000 | React UI |
| Backend API | http://localhost:3001/api | REST API |
| Health Check | http://localhost:3001/api/health | Server status |

## Support

Having issues? Check:
1. Node.js version is 16+: `node --version`
2. All dependencies installed: `npm install`
3. Backend is running on port 3001
4. No other apps using ports 3000 or 3001

---

**Enjoy journaling! 🌲**
