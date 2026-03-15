#!/usr/bin/env node

/**
 * Simple API test script
 * Run with: node test-api.js
 */

const API_URL = process.env.API_URL || 'http://localhost:3001/api';

async function testAPI() {
  console.log('🧪 Testing ArvyaX Journal API\n');
  
  const userId = 'test-user-' + Date.now();
  let testsPassed = 0;
  let testsFailed = 0;

  // Test 1: Health check
  try {
    console.log('1️⃣  Testing health endpoint...');
    const response = await fetch(`${API_URL}/health`);
    const data = await response.json();
    
    if (response.ok && data.status === 'ok') {
      console.log('   ✅ Health check passed\n');
      testsPassed++;
    } else {
      console.log('   ❌ Health check failed\n');
      testsFailed++;
    }
  } catch (error) {
    console.log('   ❌ Health check failed:', error.message, '\n');
    testsFailed++;
  }

  // Test 2: Create journal entry
  let entryId;
  try {
    console.log('2️⃣  Testing create journal entry...');
    const response = await fetch(`${API_URL}/journal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        ambience: 'forest',
        text: 'I felt calm and peaceful listening to the rain today.'
      })
    });
    const data = await response.json();
    
    if (response.ok && data.id) {
      entryId = data.id;
      console.log('   ✅ Entry created with ID:', entryId, '\n');
      testsPassed++;
    } else {
      console.log('   ❌ Failed to create entry\n');
      testsFailed++;
    }
  } catch (error) {
    console.log('   ❌ Create entry failed:', error.message, '\n');
    testsFailed++;
  }

  // Wait for background analysis
  console.log('   ⏳ Waiting 2 seconds for background analysis...\n');
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Test 3: Analyze text
  try {
    console.log('3️⃣  Testing text analysis...');
    const response = await fetch(`${API_URL}/journal/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'I felt anxious during the mountain hike but gradually calmed down.'
      })
    });
    const data = await response.json();
    
    if (response.ok && data.emotion && data.keywords && data.summary) {
      console.log('   ✅ Analysis successful:');
      console.log('      Emotion:', data.emotion);
      console.log('      Keywords:', data.keywords.join(', '));
      console.log('      Summary:', data.summary, '\n');
      testsPassed++;
    } else {
      console.log('   ❌ Analysis failed\n');
      testsFailed++;
    }
  } catch (error) {
    console.log('   ❌ Analysis failed:', error.message, '\n');
    testsFailed++;
  }

  // Test 4: Get entries
  try {
    console.log('4️⃣  Testing get entries...');
    const response = await fetch(`${API_URL}/journal/${userId}`);
    const data = await response.json();
    
    if (response.ok && Array.isArray(data) && data.length > 0) {
      console.log('   ✅ Retrieved', data.length, 'entry/entries');
      if (data[0].emotion) {
        console.log('      First entry emotion:', data[0].emotion, '\n');
      } else {
        console.log('      (Analysis may still be processing)\n');
      }
      testsPassed++;
    } else {
      console.log('   ❌ Failed to get entries\n');
      testsFailed++;
    }
  } catch (error) {
    console.log('   ❌ Get entries failed:', error.message, '\n');
    testsFailed++;
  }

  // Test 5: Get insights
  try {
    console.log('5️⃣  Testing get insights...');
    const response = await fetch(`${API_URL}/journal/insights/${userId}`);
    const data = await response.json();
    
    if (response.ok && data.totalEntries !== undefined) {
      console.log('   ✅ Insights retrieved:');
      console.log('      Total entries:', data.totalEntries);
      console.log('      Top emotion:', data.topEmotion);
      console.log('      Most used ambience:', data.mostUsedAmbience);
      console.log('      Recent keywords:', data.recentKeywords.join(', '), '\n');
      testsPassed++;
    } else {
      console.log('   ❌ Failed to get insights\n');
      testsFailed++;
    }
  } catch (error) {
    console.log('   ❌ Get insights failed:', error.message, '\n');
    testsFailed++;
  }

  // Summary
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📊 Test Results:');
  console.log(`   ✅ Passed: ${testsPassed}/5`);
  console.log(`   ❌ Failed: ${testsFailed}/5`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (testsFailed === 0) {
    console.log('🎉 All tests passed! API is working correctly.\n');
    process.exit(0);
  } else {
    console.log('⚠️  Some tests failed. Please check the server logs.\n');
    process.exit(1);
  }
}

// Run tests
testAPI().catch(error => {
  console.error('❌ Test suite failed:', error);
  process.exit(1);
});
