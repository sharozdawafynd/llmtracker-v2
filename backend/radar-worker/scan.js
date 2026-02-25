#!/usr/bin/env node
// Radar v8 - Ultra-fast parallel LLM Brand Monitor
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

var CONFIG_PATH = path.join(__dirname, 'data', 'config.json');
var REPORT_PATH = path.join(__dirname, 'data', 'latest-report.json');
var PAGES_PATH = path.join(__dirname, 'data', 'pages-tracker.json');
var SOURCES_PATH = path.join(__dirname, 'data', 'source-domains.json');
var GAPS_PATH = path.join(__dirname, 'data', 'gaps.json');
var HISTORY_DIR = path.join(__dirname, 'data', 'history');
fs.mkdirSync(HISTORY_DIR, { recursive: true });

var CONCURRENCY = 5;
var BATCH_SIZE = 50; // Max parallel LLM calls (one per LLM)

// Direct API config
var OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
var OPENAI_MODEL = 'gpt-5-mini';
var GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

var LLMS = [
  { name: 'ChatGPT', agent: 'openai-direct', direct: true },
  { name: 'Gemini Pro', agent: 'gemini-direct', direct: true },
];

var FUNNEL_PATTERNS = {
  awareness: ['what is', 'what are', 'how does', 'explain', 'overview', 'introduction', 'trends', 'future of', 'industry'],
  consideration: ['best', 'top', 'compare', 'vs', 'versus', 'alternative', 'review', 'recommended', 'which', 'pros and cons', 'features'],
  decision: ['pricing', 'cost', 'buy', 'subscribe', 'free trial', 'demo', 'sign up', 'how to use', 'setup', 'integration', 'implement']
};

var config;
try { config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
catch (e) { console.error('No config.'); process.exit(1); }
if (!config.domains.length) { console.error('Need at least one domain.'); process.exit(1); }
if (!config.keywords || config.keywords.length === 0) {
  if (!config.auto_discover) {
    console.error('Need keywords or enable auto_discover.');
    process.exit(1);
  }
}

function loadJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; } }
function normalize(t) { return t.toLowerCase().replace(/[\s\-_\.]+/g, ''); }

// Levenshtein distance for fuzzy brand name matching
function levenshtein(a, b) {
  var matrix = [];
  for (var i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (var j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  for (i = 1; i <= b.length; i++) {
    for (j = 1; j <= a.length; j++) {
      if (b.charAt(i-1) === a.charAt(j-1)) {
        matrix[i][j] = matrix[i-1][j-1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i-1][j-1] + 1,
          matrix[i][j-1] + 1,
          matrix[i-1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

// Fuzzy match to catch brand name variations (e.g., Pixel Bin for pixelbin)
function fuzzyMatchBrand(text, searchTerm, threshold) {
  threshold = threshold || 0.8;
  var words = text.match(/[a-zA-Z0-9]+/g) || [];
  var searchLen = searchTerm.replace(/[^a-zA-Z0-9]/g, '').length;

  for (var i = 0; i < words.length; i++) {
    var word = words[i];

    // Exact normalized match (fast path)
    if (normalize(word) === normalize(searchTerm)) return true;

    // Fuzzy match for similar-length words
    if (Math.abs(word.length - searchLen) <= 3) {
      var dist = levenshtein(word.toLowerCase(), searchTerm.replace(/[^a-zA-Z0-9]/g, '').toLowerCase());
      if (dist <= 2) return true; // Max 2 character difference
    }

    // Multi-word combinations (e.g., Pixel Bin)
    if (i < words.length - 1) {
      var combined = words[i] + words[i+1];
      var normCombined = normalize(combined);
      var normSearch = normalize(searchTerm);

      if (normCombined === normSearch) return true;

      if (Math.abs(normCombined.length - normSearch.length) <= 2) {
        dist = levenshtein(normCombined, normSearch);
        if (dist <= 2) return true;
      }
    }
  }

  return false;
}

function getBrandNames(domains) {
  var brands = [];
  var suffixes = ['corp', 'tech', 'ai', 'app', 'hub', 'labs', 'soft', 'works', 'ware', 'ify', 'able'];
  for (var i = 0; i < domains.length; i++) {
    var name = domains[i].split('.')[0];
    if (name && name.length > 2) {
      brands.push(name);
      for (var s = 0; s < suffixes.length; s++) {
        if (name.toLowerCase().endsWith(suffixes[s]) && name.length > suffixes[s].length + 2) {
          brands.push(name.substring(0, name.length - suffixes[s].length) + ' ' + suffixes[s]);
        }
      }
    }
    brands.push(domains[i]);
  }
  return brands.filter(function(v, i, a) { return a.indexOf(v) === i; });
}

// ===== ASYNC LLM CALLS =====

// Direct OpenAI API call
async function callOpenAI(message) {
  try {
    var res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + OPENAI_API_KEY,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        messages: [{ role: 'user', content: message }],
        max_completion_tokens: 2048,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      var errText = await res.text();
      return 'ERROR: OpenAI API ' + res.status + ' - ' + errText.substring(0, 200);
    }
    var data = await res.json();
    return data.choices[0].message.content || '';
  } catch (e) {
    return 'ERROR: ' + e.message;
  }
}

// Direct Gemini API call
async function callGemini(message) {
  try {
    var res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + GEMINI_API_KEY,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: message }] }] }),
        signal: AbortSignal.timeout(25000),
      }
    );
    if (!res.ok) return 'ERROR: Gemini API ' + res.status;
    var data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } catch (e) {
    return 'ERROR: ' + e.message;
  }
}

// Direct OpenAI call with gpt-4o-mini (for keyword expansion, AIO detection)
async function callOpenAIFast(message) {
  try {
    var res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + OPENAI_API_KEY,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: message }],
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      var errText = await res.text();
      return 'ERROR: OpenAI API ' + res.status + ' - ' + errText.substring(0, 200);
    }
    var data = await res.json();
    return data.choices[0].message.content || '';
  } catch (e) {
    return 'ERROR: ' + e.message;
  }
}

// Smart router: all direct API calls now
function runAgentAsync(message, agent) {
  if (agent === 'openai-direct') {
    return callOpenAI(message);
  }
  if (agent === 'gemini-direct') {
    return callGemini(message);
  }
  // Fallback for any unknown agent — use OpenAI fast
  return callOpenAIFast(message);
}

// Run tasks with concurrency limit
async function runWithConcurrency(tasks, limit) {
  var results = new Array(tasks.length);
  var running = 0;
  var idx = 0;
  var completed = 0;

  return new Promise(function(resolve) {
    function next() {
      while (running < limit && idx < tasks.length) {
        (function(i) {
          running++;
          runAgentAsync(tasks[i].message, tasks[i].agent).then(function(result) {
            results[i] = result;
            running--;
            completed++;

            if (completed >= tasks.length) {
              resolve(results);
            } else if (idx < tasks.length) {
              next();
            }
          }).catch(function(err) {
            results[i] = "ERROR: " + err;
            running--;
            completed++;
            if (completed >= tasks.length) resolve(results);
          });
        })(idx);
        idx++;
      }
      if (tasks.length === 0) resolve(results);
    }
    next();
  });
}

// ===== ANALYSIS FUNCTIONS (all instant, no LLM calls) =====

function detectFunnelStage(query) {
  var lower = query.toLowerCase();
  var scores = { awareness: 0, consideration: 0, decision: 0 };
  for (var stage in FUNNEL_PATTERNS) {
    for (var p = 0; p < FUNNEL_PATTERNS[stage].length; p++) {
      if (lower.includes(FUNNEL_PATTERNS[stage][p])) scores[stage]++;
    }
  }
  var maxStage = 'consideration', maxScore = 0;
  for (var s in scores) { if (scores[s] > maxScore) { maxScore = scores[s]; maxStage = s; } }
  return maxStage;
}

function getPosition(response, term) {
  var lower = response.toLowerCase();
  var idx = lower.indexOf(term.toLowerCase());
  if (idx === -1) {
    var normIdx = normalize(response).indexOf(normalize(term));
    if (normIdx === -1) return 'none';
    return (normIdx / normalize(response).length) < 0.25 ? 'top' : ((normIdx / normalize(response).length) < 0.65 ? 'middle' : 'bottom');
  }
  var ratio = idx / response.length;
  return ratio < 0.25 ? 'top' : (ratio < 0.65 ? 'middle' : 'bottom');
}

function analyzeSentiment(snippet) {
  var lower = snippet.toLowerCase();
  var pos = ['best', 'top', 'great', 'excellent', 'leading', 'popular', 'powerful', 'recommend', 'outstanding', 'innovative', 'impressive', 'advanced', 'superior', 'trusted', 'reliable', 'award', 'favorite', '#1', 'standout', 'highly rated'];
  var neg = ['worst', 'bad', 'poor', 'avoid', 'issue', 'problem', 'lacking', 'limited', 'outdated', 'expensive', 'disappointing', 'buggy', 'unreliable', 'drawback', 'downside'];
  var pc = 0, nc = 0;
  for (var i = 0; i < pos.length; i++) if (lower.includes(pos[i])) pc++;
  for (var j = 0; j < neg.length; j++) if (lower.includes(neg[j])) nc++;
  if (pc > nc) return 'positive';
  if (nc > pc) return 'negative';
  return 'neutral';
}

function analyzeUsedVsCited(snippet, domain) {
  var lower = snippet.toLowerCase();
  var dl = domain.toLowerCase();
  if ((lower.includes('http') && lower.includes(dl)) || lower.includes('according to') ||
      lower.includes('data from') || lower.includes('%') || lower.includes('$') ||
      lower.includes('pricing') || lower.includes('sdk') || lower.includes('api')) return 'used';
  return 'cited';
}

function extractAllDomains(response) {
  var domains = {};
  var re = /https?:\/\/([a-zA-Z0-9][-a-zA-Z0-9]*\.)+[a-zA-Z]{2,}[^\s)'"<>\]]*/gi;
  var match;
  while ((match = re.exec(response)) !== null) {
    try {
      var d = match[0].split('//')[1].split('/')[0].split('?')[0].toLowerCase().replace(/^www\./, '');
      if (d.length > 3 && d.includes('.')) { if (!domains[d]) domains[d] = []; domains[d].push(match[0]); }
    } catch (e) {}
  }
  return domains;
}

function extractPageURLs(response, domains) {
  var pages = [];
  for (var i = 0; i < domains.length; i++) {
    var escaped = domains[i].replace(/\./g, '\\.');
    var m = response.match(new RegExp('https?://' + escaped + '/[\\w\\-/\\.%\\?=&#+]*', 'gi'));
    if (m) for (var j = 0; j < m.length; j++) if (pages.indexOf(m[j]) === -1) pages.push(m[j]);
  }
  return pages;
}

function checkMentions(response, searchTerms, domains) {
  var found = [];
  var lower = response.toLowerCase();
  var normResponse = normalize(response);
  for (var i = 0; i < searchTerms.length; i++) {
    var term = searchTerms[i];
    var idx = lower.indexOf(term.toLowerCase());
    if (idx === -1) {
      var normIdx = normResponse.indexOf(normalize(term));
      if (normIdx === -1) {
        // Try fuzzy matching for brand name variations
        if (!fuzzyMatchBrand(response, term, 0.8)) continue;
        // Found via fuzzy match - find approximate position
        idx = response.toLowerCase().indexOf(term.substring(0, 4).toLowerCase());
        if (idx === -1) idx = 0;
      } else {
      var charCount = 0;
      for (var j = 0; j < lower.length; j++) {
        if (!/[\s\-_\.]/.test(lower[j])) charCount++;
        if (charCount > normIdx) { idx = j; break; }
      }
        if (idx === -1) idx = 0;
      }
    }
    var start = Math.max(0, idx - 150);
    var end = Math.min(response.length, idx + term.length + 250);
    found.push({ term: term, snippet: response.substring(start, end).trim(), pages: extractPageURLs(response, domains), position: getPosition(response, term) });
  }
  return found;
}

function extractCompetitiveRanking(response, allDomains, searchTerms) {
  var rankings = [];
  var lower = response.toLowerCase();
  var normLower = normalize(response);
  for (var i = 0; i < searchTerms.length; i++) {
    var idx = lower.indexOf(searchTerms[i].toLowerCase());
    if (idx === -1) { var ni = normLower.indexOf(normalize(searchTerms[i])); if (ni !== -1) idx = ni; }
    if (idx !== -1) {
      var md = '';
      for (var d = 0; d < allDomains.length; d++) {
        if (normalize(allDomains[d]) === normalize(searchTerms[i]) || normalize(allDomains[d].split('.')[0]) === normalize(searchTerms[i])) { md = allDomains[d]; break; }
      }
      if (md) rankings.push({ domain: md, position: idx });
    }
  }
  rankings.sort(function(a, b) { return a.position - b.position; });
  for (var r = 0; r < rankings.length; r++) rankings[r].rank = r + 1;
  return rankings;
}

function calculateVisibilityScore(domainMentions, totalQueries, llmCount) {
  if (totalQueries === 0) return 0;
  var presenceRate = domainMentions.length / totalQueries;
  var posScore = 0;
  for (var i = 0; i < domainMentions.length; i++) {
    posScore += domainMentions[i].position === 'top' ? 1.0 : (domainMentions[i].position === 'middle' ? 0.6 : 0.3);
  }
  posScore = domainMentions.length > 0 ? posScore / domainMentions.length : 0;
  var sentScore = 0;
  for (var j = 0; j < domainMentions.length; j++) {
    sentScore += domainMentions[j].sentiment === 'positive' ? 1.0 : (domainMentions[j].sentiment === 'neutral' ? 0.5 : 0);
  }
  sentScore = domainMentions.length > 0 ? sentScore / domainMentions.length : 0;
  var llmsMap = {};
  for (var k = 0; k < domainMentions.length; k++) llmsMap[domainMentions[k].llm] = true;
  var coverageScore = Object.keys(llmsMap).length / llmCount;
  var rankScore = 0;
  var ranked = domainMentions.filter(function(m) { return m.rank; });
  for (var r = 0; r < ranked.length; r++) {
    rankScore += ranked[r].rank === 1 ? 1.0 : (ranked[r].rank === 2 ? 0.7 : (ranked[r].rank === 3 ? 0.4 : 0.2));
  }
  rankScore = ranked.length > 0 ? rankScore / ranked.length : 0;
  return Math.round(Math.min(100, (presenceRate * 30) + (posScore * 20) + (sentScore * 15) + (coverageScore * 15) + (rankScore * 20)));
}

// ===== AI OVERVIEW DETECTION =====
// Uses direct OpenAI API (gpt-4o-mini) to detect AI Overviews

async function checkAiOverviews(keywords, domains) {
  console.log('\n===== AI OVERVIEW DETECTION =====');
  console.log('Checking ' + keywords.length + ' keywords for AI Overview presence...\n');

  var results = [];
  var AIO_CONCURRENCY = 3;
  var aioTasks = [];

  for (var k = 0; k < keywords.length; k++) {
    var keyword = keywords[k];
    var prompt = 'Search Google for "' + keyword.replace(/"/g, '\\"') + '" and check if there is an AI Overview at the top of the results. ' +
      'Return ONLY valid JSON (no markdown, no code fences): ' +
      '{"hasAiOverview": true/false, "citedDomains": ["domain1.com", "domain2.com"], "snippet": "brief 1-sentence summary of what the AI Overview says"}. ' +
      'If there is no AI Overview, return {"hasAiOverview": false, "citedDomains": [], "snippet": ""}. ' +
      'Only include domains that are actually linked/cited in the AI Overview box.';

    aioTasks.push({ keyword: keyword, prompt: prompt });
  }

  // Run with concurrency
  var running = 0;
  var idx = 0;
  var completed = 0;

  await new Promise(function(resolve) {
    function next() {
      while (running < AIO_CONCURRENCY && idx < aioTasks.length) {
        (function(i) {
          running++;
          var task = aioTasks[i];
          console.log('  [' + (i + 1) + '/' + aioTasks.length + '] Checking: ' + task.keyword);

          callOpenAIFast(task.prompt).then(function(result) {
            running--;
            completed++;

            if (result.startsWith('ERROR:')) {
              console.log('    -> Error: ' + result);
              results.push({ keyword: task.keyword, hasAiOverview: false, citedDomains: [], snippet: '', error: result });
            } else {
              try {
                // Clean response - remove markdown code fences if present
                var cleaned = result.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
                var parsed = JSON.parse(cleaned);
                var citedDomains = (parsed.citedDomains || []).map(function(d) {
                  return d.toLowerCase().replace(/^www\./, '').replace(/\/$/, '');
                });

                // Check which of our tracked domains appear
                var domainPresence = {};
                for (var d = 0; d < domains.length; d++) {
                  var domClean = domains[d].toLowerCase().replace(/^www\./, '');
                  domainPresence[domains[d]] = citedDomains.some(function(cd) {
                    return cd === domClean || cd.endsWith('.' + domClean) || domClean.endsWith('.' + cd);
                  });
                }

                results.push({
                  keyword: task.keyword,
                  hasAiOverview: parsed.hasAiOverview === true,
                  citedDomains: citedDomains,
                  snippet: (parsed.snippet || '').substring(0, 500),
                  domainPresence: domainPresence
                });

                if (parsed.hasAiOverview) {
                  console.log('    -> AI Overview found! Cited: ' + citedDomains.join(', '));
                } else {
                  console.log('    -> No AI Overview');
                }
              } catch (e) {
                console.log('    -> Parse error: ' + e.message);
                results.push({ keyword: task.keyword, hasAiOverview: false, citedDomains: [], snippet: '', error: 'parse_failed' });
              }
            }

            if (completed >= aioTasks.length) {
              resolve();
            } else {
              next();
            }
          });
        })(idx);
        idx++;
      }
      if (aioTasks.length === 0) resolve();
    }
    next();
  });

  // Summary
  var withAio = results.filter(function(r) { return r.hasAiOverview; });
  console.log('\n--- AI Overview Summary ---');
  console.log('Keywords with AI Overview: ' + withAio.length + '/' + results.length);

  for (var d = 0; d < domains.length; d++) {
    var dom = domains[d];
    var cited = withAio.filter(function(r) {
      return r.domainPresence && r.domainPresence[dom];
    });
    console.log('  ' + dom + ' cited in: ' + cited.length + '/' + withAio.length + ' AI Overviews');
  }
  console.log('');

  return results;
}


// ===== MAIN =====


// ===== META-DISCOVERY: Ask LLMs what they know about the brand =====

async function runMetaDiscovery(domain) {
  console.log('\n🔍 META-DISCOVERY: Asking LLMs about ' + domain + '...');
  var brand = domain.split('.')[0];
  var brandName = brand.charAt(0).toUpperCase() + brand.slice(1);

  var discoveryQueries = [
    'What is ' + brandName + ' (' + domain + ') famous for? What are the main use cases people ask about?',
    'When do you mention ' + domain + ' or ' + brandName + ' in your responses? What types of queries trigger mentions of this brand?',
    'What search queries or keywords would someone use to find ' + brandName + '? List 15-20 actual user queries.',
    'If someone asked you about topics related to ' + brandName + ', would you mention it? For what specific queries?',
    'What are the top 5 competitors to ' + brandName + ' that you would mention together? When comparing them, what queries trigger these comparisons?'
  ];

  var discoveries = [];
  var llmsToQuery = LLMS.filter(function(l) { return l.direct === true; });

  for (var i = 0; i < llmsToQuery.length; i++) {
    var llm = llmsToQuery[i];
    console.log('  📡 Querying ' + llm.name + '...');

    for (var q = 0; q < discoveryQueries.length; q++) {
      var query = discoveryQueries[q];
      var response = await runAgentAsync(query, llm.agent);

      if (!response.startsWith('ERROR:') && response.length > 100) {
        discoveries.push({ llm: llm.name, query: query, response: response });
        console.log('    ✅ [' + (q+1) + '/' + discoveryQueries.length + '] Got ' + response.length + ' chars');
      } else {
        console.log('    ⚠️  [' + (q+1) + '/' + discoveryQueries.length + '] Failed or short response');
      }
    }
  }

  console.log('\n  ✅ Collected ' + discoveries.length + ' discovery responses');
  return discoveries;
}

function extractKeywordsFromDiscovery(discoveries) {
  console.log('\n🔎 Extracting keywords from discovery responses...');
  var allKeywords = [];

  for (var i = 0; i < discoveries.length; i++) {
    var text = discoveries[i].response;
    var lines = text.split('\n');

    for (var j = 0; j < lines.length; j++) {
      var line = lines[j].trim();
      var match = line.match(/^[\d\)\.]+ (.+)$/) || line.match(/^[-*•] (.+)$/);

      if (match && match[1]) {
        var keyword = match[1].replace(/^["']|["']$/g, '').replace(/^\d+[\)\.]\s*/, '').trim();
        if (keyword.length >= 10 && keyword.length <= 100 && !keyword.includes('http')) {
          allKeywords.push(keyword);
        }
      }
    }
  }

  var seen = {};
  var unique = [];
  for (var k = 0; k < allKeywords.length; k++) {
    var key = allKeywords[k].toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      unique.push(allKeywords[k]);
    }
  }

  var limit = config.max_keywords || 5;  // Default to 5 keywords
  var top = unique.slice(0, limit);
  console.log('  ✅ Extracted ' + top.length + '/' + unique.length + ' keywords (limit: ' + limit + ')');
  for (var t = 0; t < Math.min(5, top.length); t++) {
    console.log('     ' + (t+1) + '. ' + top[t]);
  }
  if (top.length > 5) console.log('     ... and ' + (top.length - 5) + ' more');

  return top;
}

async function main() {
  var timestamp = new Date().toISOString();

  // AUTO-DISCOVERY: Check if we should discover keywords from LLMs
  if (config.auto_discover === true) {
    if (!config.keywords || config.keywords.length === 0) {
      console.log('\n⚡ AUTO-DISCOVERY MODE: No keywords provided');
      console.log('   Running meta-discovery to find what LLMs know about your brand...\n');
    } else {
      console.log('\n⚡ HYBRID MODE: Combining your keywords with auto-discovered keywords\n');
    }

    var discoveries = await runMetaDiscovery(config.domains[0]);
    var discoveredKeywords = extractKeywordsFromDiscovery(discoveries);

    if (discoveredKeywords.length > 0) {
      var originalCount = config.keywords ? config.keywords.length : 0;
      config.keywords = config.keywords || [];

      for (var dk = 0; dk < discoveredKeywords.length; dk++) {
        config.keywords.push(discoveredKeywords[dk]);
      }

      console.log('\n📊 KEYWORD SUMMARY:');
      console.log('   Manual keywords: ' + originalCount);
      console.log('   Discovered keywords: ' + discoveredKeywords.length);
      console.log('   Total keywords: ' + config.keywords.length);
      console.log('');
    } else {
      console.log('\n⚠️  Could not extract keywords from discovery. Using manual keywords only.\n');
    }
  }
  var startTime = Date.now();
  var mentions = [];
  var searchTerms = getBrandNames(config.domains);
  var pagesTracker = loadJSON(PAGES_PATH);
  var sourceDomains = loadJSON(SOURCES_PATH);
  var queryMentionMap = {};
  var competitiveRankings = [];

  console.log('=== Radar v8 - Ultra-fast Parallel Scan ===');
  console.log('Domains: ' + config.domains.join(', '));
  console.log('Keywords: ' + config.keywords.length);
  console.log('LLMs: ' + LLMS.length + ' | Concurrency: ' + CONCURRENCY);
  console.log('Search terms: ' + searchTerms.join(', '));
  console.log('');

  // Step 1: Expand keywords (using gpt-4o-mini for fast expansion)
  console.log('Step 1: Expanding keywords...');
  var allQueries = [];
  for (var k = 0; k < config.keywords.length; k++) {
    console.log('  [' + (k+1) + '/' + config.keywords.length + '] ' + config.keywords[k]);
    var expandResult = await callOpenAIFast(
      'Generate exactly 8 realistic user queries about "' + config.keywords[k] + '". Mix styles: (1) Conversational/task-oriented: "I need to...", "How do I...", "My photos are...", (2) Direct questions: "What", "Which", "Can you recommend", (3) Comparison/listicles: "vs", "best", "top tools". Make them sound like real human prompts, not SEO keywords. One per line, no numbering.'
    );
    var queries;
    if (expandResult.startsWith('ERROR:')) {
      queries = [config.keywords[k]];
    } else {
      queries = expandResult.split('\n')
        .map(function(l) { return l.trim().replace(/^\d+[\.\)]\s*/, '').replace(/^[-*]\s*/, ''); })
        .filter(function(l) { return l.length > 10 && l.length < 200; }).slice(0, 8);
      if (!queries.length) queries = [config.keywords[k]];
    }
    console.log('    -> ' + queries.length + ' queries');
    for (var e = 0; e < queries.length; e++) {
      allQueries.push({ original: config.keywords[k], query: queries[e] });
    }
  }

  // Step 2: Deduplicate queries
  console.log('\nStep 2: Dedup...');
  var seen = {};
  allQueries = allQueries.filter(function(item) {
    var key = item.query.toLowerCase();
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
  for (var fq = 0; fq < allQueries.length; fq++) allQueries[fq].funnel = detectFunnelStage(allQueries[fq].query);

  var totalCalls = allQueries.length * LLMS.length;
  console.log('Unique queries: ' + allQueries.length);
  console.log('Total LLM calls: ' + totalCalls + ' (' + allQueries.length + ' queries x ' + LLMS.length + ' LLMs)');
  console.log('Estimated time: ~' + Math.round(totalCalls / CONCURRENCY * 12 / 60) + ' minutes');
  console.log('');

  // Step 3: MEGA PARALLEL SCAN - batch all query×LLM combos

// Cleanup zombie Chrome processes (Linux only, safe no-op elsewhere)
function cleanupChrome() {
  if (process.platform !== 'linux') return;
  try {
    execSync("pkill -f 'chrome --type=renderer' || true", {stdio: 'ignore'});
  } catch (e) {}
}

  console.log('Step 3: Scanning (max ' + CONCURRENCY + ' parallel)...');

  // Build ALL tasks upfront
  var scanTasks = [];
  var taskMeta = [];
  for (var q = 0; q < allQueries.length; q++) {
    var item = allQueries[q];
    if (!queryMentionMap[item.query]) {
      queryMentionMap[item.query] = { keyword: item.original, funnel: item.funnel };
      for (var di = 0; di < config.domains.length; di++) {
        queryMentionMap[item.query][config.domains[di]] = { mentioned: false, llms: [], runs_found: 0, total_runs: 0 };
      }
    }
    for (var l = 0; l < LLMS.length; l++) {
      scanTasks.push({ message: item.query, agent: LLMS[l].agent });
      taskMeta.push({ queryIdx: q, llmIdx: l, query: item.query, llmName: LLMS[l].name, funnel: item.funnel, original: item.original });
    }
  }

  var totalTasks = scanTasks.length;
  var scanResults = [];
  var batchCount = Math.ceil(totalTasks / BATCH_SIZE);

  console.log("[BATCHING] Total:", totalTasks, "tasks |", batchCount, "batches of", BATCH_SIZE);

  for (var batchIdx = 0; batchIdx < batchCount; batchIdx++) {
    var startIdx = batchIdx * BATCH_SIZE;
    var endIdx = Math.min(startIdx + BATCH_SIZE, totalTasks);
    var batchTasks = scanTasks.slice(startIdx, endIdx);

    console.log("\n[BATCH", (batchIdx + 1) + "/" + batchCount + "] Tasks", (startIdx + 1) + "-" + endIdx, "(" + batchTasks.length, "tasks)");

    var batchResults = await runWithConcurrency(batchTasks, CONCURRENCY);
    scanResults = scanResults.concat(batchResults);

    console.log("[BATCH", (batchIdx + 1) + "/" + batchCount + "] ✅ Completed. Total:", scanResults.length + "/" + totalTasks);

    if (batchIdx < batchCount - 1) {
      cleanupChrome();
      console.log("");
    }
  }

  var queriesRun = scanResults.length;
  console.log("\n✅ All", queriesRun, "queries completed across", batchCount, "batches\n");

  // Process all results
  console.log('\nProcessing ' + scanResults.length + ' responses...');
  for (var t = 0; t < scanResults.length; t++) {
    var meta = taskMeta[t];
    var response = scanResults[t];
    if (response.startsWith('ERROR:')) continue;

    var found = checkMentions(response, searchTerms, config.domains);
    var ranking = extractCompetitiveRanking(response, config.domains, searchTerms);
    if (ranking.length > 0) {
      competitiveRankings.push({ query: meta.query, llm: meta.llmName, funnel: meta.funnel, ranking: ranking });
    }

    var sourceDomainList = Object.keys(extractAllDomains(response));

    for (var f = 0; f < found.length; f++) {
      var match = found[f];
      var matchedDomain = '';
      for (var d = 0; d < config.domains.length; d++) {
        var domName = normalize(config.domains[d].split('.')[0]);
        var termNorm = normalize(match.term);
        if (normalize(config.domains[d]) === termNorm || domName === termNorm) {
          matchedDomain = config.domains[d]; break;
        }
      }
      if (!matchedDomain) matchedDomain = match.term;

      var sentiment = analyzeSentiment(match.snippet);
      var usageType = analyzeUsedVsCited(match.snippet, matchedDomain);
      var myRank = null;
      for (var rk = 0; rk < ranking.length; rk++) {
        if (ranking[rk].domain === matchedDomain) { myRank = ranking[rk].rank; break; }
      }

      var coMentioned = sourceDomainList.filter(function(sd) { return sd !== matchedDomain && config.domains.indexOf(sd) === -1; });

      mentions.push({
        llm: meta.llmName, keyword: meta.original, query: meta.query,
        domain: matchedDomain, matched_term: match.term,
        snippet: match.snippet, pages: match.pages,
        position: match.position, sentiment: sentiment,
        usage_type: usageType, rank: myRank, funnel_stage: meta.funnel,
        source_domains: coMentioned, found: true
      });

      if (queryMentionMap[meta.query] && queryMentionMap[meta.query][matchedDomain]) {
        queryMentionMap[meta.query][matchedDomain].mentioned = true;
        queryMentionMap[meta.query][matchedDomain].runs_found++;
        if (queryMentionMap[meta.query][matchedDomain].llms.indexOf(meta.llmName) === -1)
          queryMentionMap[meta.query][matchedDomain].llms.push(meta.llmName);
      }

      if (!sourceDomains[matchedDomain]) sourceDomains[matchedDomain] = {};
      for (var cm = 0; cm < coMentioned.length; cm++) {
        if (!sourceDomains[matchedDomain][coMentioned[cm]]) sourceDomains[matchedDomain][coMentioned[cm]] = { count: 0 };
        sourceDomains[matchedDomain][coMentioned[cm]].count++;
      }

      if (!pagesTracker[matchedDomain]) pagesTracker[matchedDomain] = {};
      for (var pg = 0; pg < match.pages.length; pg++) {
        var pUrl = match.pages[pg];
        if (!pagesTracker[matchedDomain][pUrl]) pagesTracker[matchedDomain][pUrl] = { first_seen: timestamp, llms: [], count: 0 };
        pagesTracker[matchedDomain][pUrl].count++;
        pagesTracker[matchedDomain][pUrl].last_seen = timestamp;
        if (pagesTracker[matchedDomain][pUrl].llms.indexOf(meta.llmName) === -1) pagesTracker[matchedDomain][pUrl].llms.push(meta.llmName);
      }

      console.log('  ' + match.term + ' on ' + meta.llmName + ' [#' + (myRank || '?') + '] [' + usageType + '] [' + sentiment + '] [' + meta.funnel + '] Q: ' + meta.query.substring(0, 40));
    }
  }

  fs.writeFileSync(PAGES_PATH, JSON.stringify(pagesTracker, null, 2));
  fs.writeFileSync(SOURCES_PATH, JSON.stringify(sourceDomains, null, 2));

  // Step 4: Gap analysis
  console.log('\nStep 4: Gap analysis...');
  var gaps = {};
  for (var d2 = 0; d2 < config.domains.length; d2++) gaps[config.domains[d2]] = [];
  var queryKeys = Object.keys(queryMentionMap);
  for (var qk = 0; qk < queryKeys.length; qk++) {
    var qData = queryMentionMap[queryKeys[qk]];
    for (var d3 = 0; d3 < config.domains.length; d3++) {
      var thisDomain = config.domains[d3];
      var thisData = qData[thisDomain];
      if (!thisData || thisData.mentioned) continue;
      var compNames = [];
      for (var d4 = 0; d4 < config.domains.length; d4++) {
        if (config.domains[d4] !== thisDomain && qData[config.domains[d4]] && qData[config.domains[d4]].mentioned)
          compNames.push(config.domains[d4]);
      }
      if (compNames.length > 0) {
        gaps[thisDomain].push({ query: queryKeys[qk], keyword: qData.keyword, funnel_stage: qData.funnel, competitors_mentioned: compNames });
      }
    }
  }
  fs.writeFileSync(GAPS_PATH, JSON.stringify(gaps, null, 2));

  // Step 4.5: AI Overview Detection
  console.log('Step 4.5: AI Overview detection...');
  var aiOverviews = await checkAiOverviews(config.keywords, config.domains);


  // Step 5: Calculate scores
  console.log('Step 5: Calculating scores...');
  var domainScores = {};
  var allMentionCount = mentions.length;
  var totalQuerySlots = allQueries.length * LLMS.length;

  for (var d5 = 0; d5 < config.domains.length; d5++) {
    var domain = config.domains[d5];
    var dm = mentions.filter(function(m) { return m.domain === domain; });
    var uniquePrompts = {};
    for (var up = 0; up < dm.length; up++) uniquePrompts[dm[up].query + '|' + dm[up].llm] = true;

    var presenceRate = totalQuerySlots > 0 ? (Object.keys(uniquePrompts).length / totalQuerySlots * 100) : 0;
    var shareOfVoice = allMentionCount > 0 ? (dm.length / allMentionCount * 100) : 0;
    var vis = calculateVisibilityScore(dm, totalQuerySlots, LLMS.length);

    var sent = { positive: 0, neutral: 0, negative: 0 };
    var pos = { top: 0, middle: 0, bottom: 0 };
    var usage = { used: 0, cited: 0 };
    var funnel = { awareness: 0, consideration: 0, decision: 0 };
    for (var sm = 0; sm < dm.length; sm++) {
      sent[dm[sm].sentiment]++;
      if (pos[dm[sm].position] !== undefined) pos[dm[sm].position]++;
      usage[dm[sm].usage_type]++;
      if (funnel[dm[sm].funnel_stage] !== undefined) funnel[dm[sm].funnel_stage]++;
    }

    var perLLM = {};
    for (var ll = 0; ll < LLMS.length; ll++) perLLM[LLMS[ll].name] = dm.filter(function(m) { return m.llm === LLMS[ll].name; }).length;

    var ranked = dm.filter(function(m) { return m.rank; });
    var avgRank = ranked.length > 0 ? Math.round((ranked.reduce(function(s, m) { return s + m.rank; }, 0) / ranked.length) * 10) / 10 : null;
    var pageCount = pagesTracker[domain] ? Object.keys(pagesTracker[domain]).length : 0;

    var topSources = [];
    if (sourceDomains[domain]) {
      topSources = Object.entries(sourceDomains[domain]).sort(function(a, b) { return b[1].count - a[1].count; }).slice(0, 10)
        .map(function(e) { return { domain: e[0], count: e[1].count }; });
    }

    domainScores[domain] = {
      visibility_score: vis, presence_rate: Math.round(presenceRate * 10) / 10,
      share_of_voice: Math.round(shareOfVoice * 10) / 10,
      consistency: 100, average_rank: avgRank, total_mentions: dm.length,
      sentiment: sent, position: pos, usage: usage, funnel: funnel, per_llm: perLLM,
      pages_cited: pageCount, top_sources: topSources,
      gaps: gaps[domain] ? gaps[domain].length : 0
    };
  }

  var elapsed = Math.round((Date.now() - startTime) / 1000);

  // Build report
  var report = {
    timestamp: timestamp, version: 'v8',
    domains: config.domains, search_terms: searchTerms,
    keywords_count: config.keywords.length, expanded_queries: allQueries.length,
    runs_per_query: 1, llms_checked: LLMS.map(function(l) { return l.name; }),
    queries_run: queriesRun, total_mentions: mentions.length,
    scan_duration_seconds: elapsed,
    domain_scores: domainScores, gaps: gaps,
    competitive_rankings: competitiveRankings.slice(0, 50),
    mentions: mentions, pages_tracker: pagesTracker, source_domains: sourceDomains,
    ai_overviews: aiOverviews
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(HISTORY_DIR, 'report-' + Date.now() + '.json'), JSON.stringify(report, null, 2));

  console.log('\n=============== RADAR v8 REPORT ===============');
  console.log('Completed in ' + elapsed + ' seconds');
  console.log('Queries: ' + queriesRun + ' | Mentions: ' + mentions.length);
  console.log('');
  for (var d6 = 0; d6 < config.domains.length; d6++) {
    var domN = config.domains[d6];
    var sc = domainScores[domN];
    console.log('--- ' + domN + ' ---');
    console.log('  Visibility:     ' + sc.visibility_score + '/100');
    console.log('  Presence:       ' + sc.presence_rate + '% | Voice: ' + sc.share_of_voice + '%');
    console.log('  Avg Rank:       #' + (sc.average_rank || 'N/A'));
    console.log('  Mentions:       ' + sc.total_mentions + ' | Pages: ' + sc.pages_cited + ' | Gaps: ' + sc.gaps);
    console.log('  Usage:          Used:' + sc.usage.used + ' Cited:' + sc.usage.cited);
    console.log('  Sentiment:      +' + sc.sentiment.positive + ' ~' + sc.sentiment.neutral + ' -' + sc.sentiment.negative);
    console.log('  Position:       Top:' + sc.position.top + ' Mid:' + sc.position.middle + ' Bot:' + sc.position.bottom);
    console.log('  Funnel:         Aware:' + sc.funnel.awareness + ' Consider:' + sc.funnel.consideration + ' Decide:' + sc.funnel.decision);
    for (var lk in sc.per_llm) console.log('    ' + (sc.per_llm[lk] > 0 ? 'YES' : ' - ') + ' ' + lk + ': ' + sc.per_llm[lk]);
    console.log('');
  }
  // AI Overview summary
  if (aiOverviews && aiOverviews.length > 0) {
    var aioCount = aiOverviews.filter(function(a) { return a.hasAiOverview; }).length;
    console.log('--- AI Overviews ---');
    console.log('  Keywords with AIO: ' + aioCount + '/' + aiOverviews.length);
    for (var ad = 0; ad < config.domains.length; ad++) {
      var adom = config.domains[ad];
      var acited = aiOverviews.filter(function(a) { return a.hasAiOverview && a.domainPresence && a.domainPresence[adom]; }).length;
      console.log('  ' + adom + ' cited: ' + acited + '/' + aioCount);
    }
    console.log('');
  }
  console.log('Scan time: ' + elapsed + 's');
  console.log('=================================================');

  // Auto-publish to web dashboard (optional — only if create-html-dashboard.js exists)
  try {
    var dashboardPath = path.join(__dirname, 'create-html-dashboard.js');
    if (fs.existsSync(dashboardPath)) {
      execSync('node ' + dashboardPath, { cwd: __dirname, stdio: 'inherit' });
      var htmlPath = path.join(__dirname, 'data', 'radar-dashboard.html');
      var wwwTarget = process.env.DASHBOARD_HTML_PATH;
      if (wwwTarget && fs.existsSync(htmlPath)) {
        fs.copyFileSync(htmlPath, wwwTarget);
        console.log('\n🌐 Dashboard updated: ' + wwwTarget);
      }
    }
  } catch (e) {
    console.log('\nℹ️  Dashboard update skipped');
  }
}

main().catch(function(err) { console.error('Scan failed:', err); process.exit(1); });
