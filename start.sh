#!/bin/bash

# Quick Start Script for ArvyaX Journal System
# This script sets up and runs the application with minimal steps

set -e  # Exit on error

echo "🌲 ArvyaX Journal System - Quick Start"
echo "======================================"
echo ""

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 16+ first."
    echo "   Visit: https://nodejs.org/"
    exit 1
fi

echo "✅ Node.js version: $(node --version)"
echo ""

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed."
    exit 1
fi

echo "✅ npm version: $(npm --version)"
echo ""

# Install backend dependencies
echo "📦 Installing backend dependencies..."
npm install --silent
echo "✅ Backend dependencies installed"
echo ""

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
cd client
npm install --silent
cd ..
echo "✅ Frontend dependencies installed"
echo ""

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cp .env.example .env
    echo "✅ .env file created"
    echo ""
    echo "⚠️  Note: You can add your Anthropic API key to .env for better analysis"
    echo "   The system will work without it using fallback analysis."
    echo "   Get a free API key at: https://console.anthropic.com/"
    echo ""
fi

# Ask user if they want to run tests
echo "Would you like to run the API tests first? (y/n)"
read -r RUN_TESTS

if [[ "$RUN_TESTS" =~ ^[Yy]$ ]]; then
    echo ""
    echo "🧪 Starting server for testing..."
    
    # Start server in background
    npm start &
    SERVER_PID=$!
    
    # Wait for server to start
    echo "⏳ Waiting for server to start..."
    sleep 5
    
    # Run tests
    echo ""
    node test-api.js
    TEST_RESULT=$?
    
    # Kill server
    kill $SERVER_PID 2>/dev/null || true
    
    if [ $TEST_RESULT -eq 0 ]; then
        echo ""
        echo "✅ All tests passed!"
    else
        echo ""
        echo "⚠️  Some tests failed, but you can still run the app."
    fi
    
    echo ""
fi

# Start the application
echo "🚀 Starting the application..."
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  The application will start in two parts:"
echo "  "
echo "  1. Backend API  → http://localhost:3001/api"
echo "  2. Frontend UI  → http://localhost:3000"
echo "  "
echo "  Press Ctrl+C to stop the servers"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "Starting backend server..."
echo ""

# Function to clean up on exit
cleanup() {
    echo ""
    echo "🛑 Shutting down servers..."
    kill $BACKEND_PID 2>/dev/null || true
    kill $FRONTEND_PID 2>/dev/null || true
    exit 0
}

trap cleanup INT TERM

# Start backend
npm start &
BACKEND_PID=$!

# Wait for backend to start
sleep 3

# Start frontend
echo ""
echo "Starting frontend..."
echo ""
cd client
npm start &
FRONTEND_PID=$!
cd ..

# Wait for user to stop
wait
