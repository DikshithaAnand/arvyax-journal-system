# 🚀 Deployment Guide

This guide covers multiple deployment options for the ArvyaX Journal System.

## Quick Start Options

### Option 1: Local Development (Recommended for Testing)

```bash
# 1. Install dependencies
npm install
cd client && npm install && cd ..

# 2. Set up environment
cp .env.example .env
# Edit .env and add your Anthropic API key (optional)

# 3. Run in development mode
# Terminal 1 - Backend
npm start

# Terminal 2 - Frontend
cd client && npm start

# Access at http://localhost:3000
```

### Option 2: Docker (Recommended for Demo)

```bash
# 1. Set your API key
export ANTHROPIC_API_KEY=your_key_here

# 2. Build and run
docker-compose up -d

# Access at http://localhost:3001
```

### Option 3: Production Build

```bash
# 1. Build frontend
cd client
npm run build
cd ..

# 2. Set environment
export NODE_ENV=production
export ANTHROPIC_API_KEY=your_key_here

# 3. Start server
npm start

# Access at http://localhost:3001
```

## Cloud Deployment

### Deploy to Render (Free Tier)

1. Create account at https://render.com

2. Create new Web Service:
   - Connect your GitHub repository
   - Build Command: `npm install && cd client && npm install && npm run build && cd ..`
   - Start Command: `npm start`

3. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `ANTHROPIC_API_KEY` = your key

4. Deploy!

### Deploy to Heroku

```bash
# 1. Install Heroku CLI
curl https://cli-assets.heroku.com/install.sh | sh

# 2. Login
heroku login

# 3. Create app
heroku create arvyax-journal

# 4. Set environment variables
heroku config:set NODE_ENV=production
heroku config:set ANTHROPIC_API_KEY=your_key_here

# 5. Deploy
git push heroku main

# 6. Open app
heroku open
```

### Deploy to Railway

1. Visit https://railway.app
2. Click "New Project"
3. Select "Deploy from GitHub repo"
4. Add environment variables:
   - `ANTHROPIC_API_KEY`
   - `NODE_ENV=production`
5. Railway auto-deploys!

### Deploy to DigitalOcean App Platform

1. Create account at https://www.digitalocean.com
2. Go to App Platform
3. Connect GitHub repository
4. Configure:
   - Build Command: `npm install && cd client && npm install && npm run build && cd ..`
   - Run Command: `npm start`
   - Environment Variables: Add `ANTHROPIC_API_KEY`
5. Launch!

## Environment Variables

| Variable | Required | Description | Default |
|----------|----------|-------------|---------|
| `PORT` | No | Server port | 3001 |
| `NODE_ENV` | No | Environment | development |
| `ANTHROPIC_API_KEY` | No* | Anthropic API key | - |

*System works without API key using fallback analysis

## Getting API Key

1. Go to https://console.anthropic.com/
2. Sign up for a free account
3. Navigate to API Keys
4. Create a new key
5. Copy and paste into `.env` file

**Free tier includes:**
- $5 credit for testing
- Enough for ~7,700 analyses

## Health Checks

All platforms support health checks via:
```
GET /api/health
```

Response:
```json
{
  "status": "ok",
  "database": "connected",
  "cache": { "keys": 5, "hits": 10, "misses": 2 }
}
```

## Database Persistence

### Development
- SQLite database stored locally as `journal.db`
- Auto-created on first run

### Docker
- Database stored in Docker volume `./data`
- Persists between container restarts

### Cloud Platforms
Database will reset on restart. For production:
1. Use PostgreSQL add-on (Heroku Postgres, Railway Postgres, etc.)
2. Update `server.js` to use PostgreSQL instead of SQLite

## Monitoring

### View Logs

**Local:**
```bash
# Backend logs in terminal
npm start

# Frontend logs in browser console
```

**Docker:**
```bash
docker-compose logs -f
```

**Heroku:**
```bash
heroku logs --tail
```

**Render/Railway:**
- View logs in dashboard

## Troubleshooting

### "Port already in use"
```bash
# Kill process on port 3001
lsof -ti:3001 | xargs kill -9
```

### "Cannot find module"
```bash
# Reinstall dependencies
rm -rf node_modules
npm install
cd client && rm -rf node_modules && npm install
```

### "Database locked"
```bash
# Delete database and restart
rm journal.db
npm start
```

### "LLM API errors"
- Verify API key is correct
- Check you have API credits
- System will automatically use fallback analysis

## Performance Optimization

### For Production

1. **Enable PM2 clustering:**
```bash
npm install -g pm2
pm2 start server.js -i max
```

2. **Add Redis caching:**
```bash
# Install Redis
# Update server.js to use Redis instead of node-cache
```

3. **Use PostgreSQL:**
```bash
# Install PostgreSQL
# Update database connection in server.js
```

## Security Checklist for Production

- [ ] Set strong `JWT_SECRET` in environment
- [ ] Enable HTTPS (platforms auto-enable)
- [ ] Add authentication middleware
- [ ] Enable CORS only for your domain
- [ ] Set up rate limiting (already included)
- [ ] Regular security updates (`npm audit fix`)
- [ ] Monitor for suspicious activity

## Cost Estimates

### Free Tier (Good for Demo)
- Hosting: $0 (Render/Railway/Heroku free tier)
- Database: $0 (SQLite)
- LLM: ~$5/month for light usage

### Small Production (~1K users)
- Hosting: $7-25/month
- Database: Included or $0-10/month
- LLM: $50-100/month
- Total: ~$60-135/month

### Medium Production (~10K users)
- Hosting: $50-100/month
- Database: $25-50/month
- LLM: $200-300/month
- Total: ~$275-450/month

## Support

For issues with this assignment:
1. Check the README.md
2. Review ARCHITECTURE.md
3. Run `node test-api.js` to verify API
4. Check server logs for errors

---

**Happy Deploying! 🚀**
