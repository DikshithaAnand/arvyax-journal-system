import React, { useState, useEffect } from 'react';
import './App.css';

const API_URL = process.env.REACT_APP_API_URL || '';

function App() {
  const [userId, setUserId] = useState('demo-user-123');
  const [ambience, setAmbience] = useState('forest');
  const [text, setText] = useState('');
  const [entries, setEntries] = useState([]);
  const [insights, setInsights] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  // Fetch entries on component mount
  useEffect(() => {
    fetchEntries();
    fetchInsights();
  }, [userId]);

  const fetchEntries = async () => {
    try {
      const response = await fetch(`${API_URL}/api/journal/${userId}`);
      const data = await response.json();
      setEntries(data);
    } catch (error) {
      console.error('Error fetching entries:', error);
    }
  };

  const fetchInsights = async () => {
    try {
      const response = await fetch(`${API_URL}/api/journal/insights/${userId}`);
      const data = await response.json();
      setInsights(data);
    } catch (error) {
      console.error('Error fetching insights:', error);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!text.trim()) {
      setMessage('Please enter some text');
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      const response = await fetch(`${API_URL}/api/journal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId,
          ambience,
          text
        })
      });

      if (response.ok) {
        setMessage('Journal entry saved successfully!');
        setText('');
        setAnalysis(null);
        
        // Refresh entries and insights
        setTimeout(() => {
          fetchEntries();
          fetchInsights();
        }, 500);
      } else {
        setMessage('Error saving entry');
      }
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!text.trim()) {
      setMessage('Please enter some text to analyze');
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      const response = await fetch(`${API_URL}/api/journal/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text })
      });

      const data = await response.json();
      setAnalysis(data);
      setMessage('Analysis complete!');
    } catch (error) {
      setMessage('Error analyzing text: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="App">
      <header className="header">
        <h1>🌲 ArvyaX Journal System</h1>
        <p>Reflect on your immersive nature sessions</p>
      </header>

      <div className="container">
        {/* New Entry Form */}
        <div className="card">
          <h2>Write New Entry</h2>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>User ID:</label>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Ambience:</label>
              <select 
                value={ambience} 
                onChange={(e) => setAmbience(e.target.value)}
              >
                <option value="forest">🌲 Forest</option>
                <option value="ocean">🌊 Ocean</option>
                <option value="mountain">⛰️ Mountain</option>
              </select>
            </div>

            <div className="form-group">
              <label>Journal Entry:</label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="How did you feel during the session?"
                rows="6"
                required
              />
            </div>

            <div className="button-group">
              <button 
                type="button" 
                onClick={handleAnalyze}
                disabled={loading}
                className="btn-secondary"
              >
                {loading ? 'Analyzing...' : 'Analyze'}
              </button>
              <button 
                type="submit"
                disabled={loading}
                className="btn-primary"
              >
                {loading ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </form>

          {message && <div className="message">{message}</div>}

          {/* Analysis Result */}
          {analysis && (
            <div className="analysis-result">
              <h3>Analysis Result</h3>
              <div className="analysis-content">
                <p><strong>Emotion:</strong> <span className="emotion-tag">{analysis.emotion}</span></p>
                <p><strong>Keywords:</strong> {analysis.keywords.join(', ')}</p>
                <p><strong>Summary:</strong> {analysis.summary}</p>
                {analysis.cached && <p className="cache-note">✓ Cached result</p>}
              </div>
            </div>
          )}
        </div>

        {/* Insights */}
        {insights && (
          <div className="card insights">
            <h2>Your Insights</h2>
            <div className="insight-grid">
              <div className="insight-item">
                <div className="insight-value">{insights.totalEntries}</div>
                <div className="insight-label">Total Entries</div>
              </div>
              <div className="insight-item">
                <div className="insight-value">{insights.topEmotion}</div>
                <div className="insight-label">Top Emotion</div>
              </div>
              <div className="insight-item">
                <div className="insight-value">{insights.mostUsedAmbience}</div>
                <div className="insight-label">Favorite Ambience</div>
              </div>
              <div className="insight-item">
                <div className="insight-value">{insights.recentKeywords.length}</div>
                <div className="insight-label">Recent Keywords</div>
              </div>
            </div>
            {insights.recentKeywords.length > 0 && (
              <div className="keywords-list">
                <strong>Recent themes:</strong>{' '}
                {insights.recentKeywords.map((kw, i) => (
                  <span key={i} className="keyword-badge">{kw}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Previous Entries */}
        <div className="card">
          <h2>Previous Entries ({entries.length})</h2>
          <div className="entries-list">
            {entries.length === 0 ? (
              <p className="no-entries">No entries yet. Start journaling!</p>
            ) : (
              entries.map((entry) => (
                <div key={entry.id} className="entry-item">
                  <div className="entry-header">
                    <span className="entry-ambience">{entry.ambience}</span>
                    <span className="entry-date">
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="entry-text">{entry.text}</p>
                  {entry.emotion && (
                    <div className="entry-meta">
                      <span className="emotion-tag">{entry.emotion}</span>
                      {entry.keywords && entry.keywords.length > 0 && (
                        <span className="keywords">
                          {entry.keywords.slice(0, 3).join(', ')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
