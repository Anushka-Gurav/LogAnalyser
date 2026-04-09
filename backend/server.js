require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const cors = require('cors');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Gemini API setup
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
let genAI = null;
let geminiModel = null;

if (GEMINI_API_KEY) {
  try {
    genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    geminiModel = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
    console.log('Gemini API initialized successfully');
  } catch (err) {
    console.warn('Failed to initialize Gemini API:', err.message);
  }
} else {
  console.warn('GEMINI_API_KEY not found. AI features disabled.');
}

// State
let currentScenario = 'none';
let lastAnalysisTime = 0;
const ANALYSIS_COOLDOWN = 30000; // 30 seconds
const recentLogs = [];
const MAX_LOGS = 20;

// Base healthy metrics
const baseMetrics = {
  cpuUsage: 25,
  memoryUsage: 45,
  requestsPerSecond: 150,
  errorRate: 0.5,
  diskUsage: 55,
  dbResponseTime: 45,
  activeConnections: 120
};

// Current metrics state
let currentMetrics = { ...baseMetrics };

// Scenario progression trackers
let scenarioStartTime = 0;

// Log templates
const logTemplates = {
  INFO: [
    { service: 'api-gateway', message: 'Request processed successfully' },
    { service: 'auth-service', message: 'User authentication completed' },
    { service: 'db-pool', message: 'Connection acquired from pool' },
    { service: 'cache-service', message: 'Cache hit for key: user_session' },
    { service: 'load-balancer', message: 'Traffic distributed to backend servers' },
    { service: 'scheduler', message: 'Scheduled job completed: cleanup_temp_files' },
    { service: 'metrics-collector', message: 'Metrics snapshot captured' }
  ],
  WARN: [
    { service: 'api-gateway', message: 'Request latency above threshold: 850ms' },
    { service: 'db-pool', message: 'Connection pool utilization at 75%' },
    { service: 'memory-manager', message: 'Heap usage approaching warning threshold' },
    { service: 'rate-limiter', message: 'Client approaching rate limit' },
    { service: 'cache-service', message: 'Cache miss ratio increasing' }
  ],
  ERROR: [
    { service: 'api-gateway', message: 'Internal server error: 500' },
    { service: 'auth-service', message: 'Authentication failed: invalid token' },
    { service: 'db-pool', message: 'Connection timeout after 5000ms' }
  ]
};

// Scenario-specific error logs
const scenarioLogs = {
  memory_leak: [
    { level: 'WARN', service: 'memory-manager', message: 'GC pressure detected - frequent collections' },
    { level: 'WARN', service: 'jvm-monitor', message: 'Old generation heap usage: 82%' },
    { level: 'ERROR', service: 'memory-manager', message: 'OutOfMemoryError: Java heap space' },
    { level: 'ERROR', service: 'container-runtime', message: 'Container approaching memory limit' },
    { level: 'WARN', service: 'memory-manager', message: 'Heap dump triggered - analyzing memory leak' },
    { level: 'ERROR', service: 'kubernetes', message: 'OOMKilled: container exceeded memory limit' }
  ],
  db_timeout: [
    { level: 'WARN', service: 'db-pool', message: 'Connection pool exhausted - waiting for available connection' },
    { level: 'ERROR', service: 'db-pool', message: 'Connection timeout: unable to acquire connection after 5000ms' },
    { level: 'ERROR', service: 'database', message: 'Query timeout exceeded: SELECT * FROM users' },
    { level: 'WARN', service: 'db-pool', message: 'Active connections: 100/100 - pool saturated' },
    { level: 'ERROR', service: 'transaction-manager', message: 'Transaction rollback due to timeout' },
    { level: 'ERROR', service: 'db-pool', message: 'Database connection refused - max connections reached' }
  ],
  api_failure: [
    { level: 'ERROR', service: 'api-gateway', message: 'HTTP 500 Internal Server Error - /api/users' },
    { level: 'ERROR', service: 'api-gateway', message: 'HTTP 503 Service Unavailable - upstream timeout' },
    { level: 'ERROR', service: 'load-balancer', message: 'No healthy upstream servers available' },
    { level: 'WARN', service: 'circuit-breaker', message: 'Circuit breaker OPEN for service: user-service' },
    { level: 'ERROR', service: 'api-gateway', message: 'Request failed after 3 retries' },
    { level: 'ERROR', service: 'health-check', message: 'Service health check failed: api-service' }
  ],
  disk_full: [
    { level: 'WARN', service: 'disk-monitor', message: 'Disk usage at 92% - approaching critical threshold' },
    { level: 'ERROR', service: 'file-system', message: 'ENOSPC: no space left on device' },
    { level: 'ERROR', service: 'log-writer', message: 'Failed to write log file: disk full' },
    { level: 'ERROR', service: 'database', message: 'Write operation failed: insufficient disk space' },
    { level: 'WARN', service: 'kubernetes', message: 'Node disk pressure detected' },
    { level: 'ERROR', service: 'container-runtime', message: 'Container start failed: no space for layer extraction' }
  ],
  deployment_regression: [
    { level: 'WARN', service: 'api-gateway', message: 'New error signature detected: NullPointerException in UserService' },
    { level: 'ERROR', service: 'api-gateway', message: 'Unhandled exception in new deployment: TypeError' },
    { level: 'WARN', service: 'metrics-collector', message: 'P99 latency increased 40% post-deployment' },
    { level: 'ERROR', service: 'feature-service', message: 'Feature flag evaluation failed - defaulting to off' },
    { level: 'WARN', service: 'canary-analysis', message: 'Canary showing degraded performance vs baseline' },
    { level: 'ERROR', service: 'api-gateway', message: 'HTTP 500 on new endpoint /api/v2/users' }
  ]
};

// Generate random fluctuation
function fluctuate(base, range) {
  return base + (Math.random() - 0.5) * range;
}

// Generate metrics based on current scenario
function generateMetrics() {
  const elapsed = (Date.now() - scenarioStartTime) / 1000; // seconds since scenario start
  
  let metrics = {
    cpuUsage: Math.min(100, Math.max(0, fluctuate(baseMetrics.cpuUsage, 10))),
    memoryUsage: Math.min(100, Math.max(0, fluctuate(baseMetrics.memoryUsage, 8))),
    requestsPerSecond: Math.max(0, Math.floor(fluctuate(baseMetrics.requestsPerSecond, 20))),
    errorRate: Math.max(0, fluctuate(baseMetrics.errorRate, 0.5)),
    diskUsage: Math.min(100, Math.max(0, fluctuate(baseMetrics.diskUsage, 3))),
    dbResponseTime: Math.max(10, Math.floor(fluctuate(baseMetrics.dbResponseTime, 15))),
    activeConnections: Math.max(0, Math.floor(fluctuate(baseMetrics.activeConnections, 15)))
  };

  // Apply scenario effects
  switch (currentScenario) {
    case 'memory_leak':
      metrics.memoryUsage = Math.min(98, 60 + elapsed * 2 + Math.random() * 5);
      metrics.cpuUsage = Math.min(85, 40 + elapsed * 0.5);
      break;
    case 'db_timeout':
      metrics.dbResponseTime = Math.min(8000, 500 + elapsed * 200 + Math.random() * 500);
      metrics.errorRate = Math.min(35, 5 + elapsed * 1.5);
      metrics.activeConnections = Math.min(200, 150 + elapsed * 3);
      break;
    case 'api_failure':
      metrics.errorRate = Math.min(50, 15 + elapsed * 2 + Math.random() * 10);
      metrics.requestsPerSecond = Math.max(20, 150 - elapsed * 5);
      break;
    case 'disk_full':
      metrics.diskUsage = Math.min(99, 75 + elapsed * 1.5);
      break;
    case 'deployment_regression':
      metrics.errorRate = Math.min(25, 3 + elapsed * 1);
      metrics.dbResponseTime = Math.min(2000, 100 + elapsed * 50);
      metrics.requestsPerSecond = Math.max(50, 150 - elapsed * 3);
      break;
  }

  // Round values
  metrics.cpuUsage = Math.round(metrics.cpuUsage * 10) / 10;
  metrics.memoryUsage = Math.round(metrics.memoryUsage * 10) / 10;
  metrics.errorRate = Math.round(metrics.errorRate * 10) / 10;
  metrics.diskUsage = Math.round(metrics.diskUsage * 10) / 10;
  metrics.dbResponseTime = Math.round(metrics.dbResponseTime);

  currentMetrics = metrics;
  return metrics;
}

// Generate log entry
function generateLog() {
  const now = new Date().toISOString();
  
  // Scenario-specific logs
  if (currentScenario !== 'none' && Math.random() > 0.3) {
    const scenarioLogList = scenarioLogs[currentScenario];
    if (scenarioLogList) {
      const log = scenarioLogList[Math.floor(Math.random() * scenarioLogList.length)];
      return {
        timestamp: now,
        level: log.level,
        service: log.service,
        message: log.message
      };
    }
  }

  // Normal logs
  const levels = ['INFO', 'INFO', 'INFO', 'WARN'];
  const level = levels[Math.floor(Math.random() * levels.length)];
  const templates = logTemplates[level];
  const template = templates[Math.floor(Math.random() * templates.length)];

  return {
    timestamp: now,
    level: level,
    service: template.service,
    message: template.message
  };
}

// Add log to buffer
function addLog(log) {
  recentLogs.push(log);
  if (recentLogs.length > MAX_LOGS) {
    recentLogs.shift();
  }
}

// Check thresholds and trigger analysis
function checkThresholds(metrics) {
  const now = Date.now();
  if (now - lastAnalysisTime < ANALYSIS_COOLDOWN) return false;

  if (
    metrics.memoryUsage > 85 ||
    metrics.errorRate > 10 ||
    metrics.dbResponseTime > 2000 ||
    metrics.diskUsage > 90 ||
    metrics.cpuUsage > 90
  ) {
    return true;
  }
  return false;
}

// Broadcast to all WebSocket clients
function broadcast(message) {
  const data = JSON.stringify(message);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

// Analyze with Gemini
async function analyzeWithGemini() {
  if (!geminiModel) {
    return {
      severity: 'unknown',
      rootCause: 'AI analysis unavailable - Gemini API not configured',
      evidence: ['GEMINI_API_KEY not set or invalid'],
      immediateActions: ['Configure GEMINI_API_KEY in environment variables'],
      affectedComponents: ['ai-service'],
      estimatedImpact: 'Manual analysis required'
    };
  }

  const prompt = `You are a senior SRE (Site Reliability Engineer). Analyse the following production metrics and recent logs and respond ONLY with valid JSON (no markdown, no explanation outside JSON).

Current metrics:
${JSON.stringify(currentMetrics, null, 2)}

Recent log lines (last 20):
${recentLogs.map(l => `[${l.timestamp}] ${l.level} [${l.service}] ${l.message}`).join('\n')}

Respond with this exact JSON structure:
{
  "severity": "critical" | "high" | "medium" | "low",
  "rootCause": "one sentence plain English root cause",
  "evidence": ["evidence point 1", "evidence point 2", "evidence point 3"],
  "immediateActions": ["action 1", "action 2", "action 3"],
  "affectedComponents": ["component1", "component2"],
  "estimatedImpact": "plain English impact description"
}`;

  try {
    const result = await geminiModel.generateContent(prompt);
    const response = await result.response;
    let text = response.text();
    
    // Strip markdown code fences if present
    text = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    
    const analysis = JSON.parse(text);
    return analysis;
  } catch (err) {
    console.error('Gemini analysis error:', err.message);
    return {
      severity: 'unknown',
      rootCause: 'AI analysis failed: ' + err.message,
      evidence: ['Error during Gemini API call'],
      immediateActions: ['Check API key', 'Retry analysis manually'],
      affectedComponents: ['ai-service'],
      estimatedImpact: 'Manual analysis may be required'
    };
  }
}

// WebSocket connection handler
wss.on('connection', (ws) => {
  console.log('Client connected');
  
  // Send current state
  ws.send(JSON.stringify({
    type: 'scenario_changed',
    data: { scenario: currentScenario }
  }));

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

// Metrics and log simulation intervals
setInterval(async () => {
  const metrics = generateMetrics();
  broadcast({
    type: 'metrics',
    data: { ...metrics, timestamp: new Date().toISOString() }
  });

  // Check thresholds for auto-analysis
  if (checkThresholds(metrics)) {
    lastAnalysisTime = Date.now();
    console.log('Threshold breach detected, triggering AI analysis...');
    const analysis = await analyzeWithGemini();
    broadcast({
      type: 'ai_analysis',
      data: { ...analysis, timestamp: new Date().toISOString() }
    });
  }
}, 2000);

setInterval(() => {
  const log = generateLog();
  addLog(log);
  broadcast({
    type: 'log',
    data: log
  });
}, 2000);

// REST Endpoints
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/inject', (req, res) => {
  const { scenario } = req.body;
  const validScenarios = ['memory_leak', 'db_timeout', 'api_failure', 'disk_full', 'deployment_regression', 'none'];
  
  if (!validScenarios.includes(scenario)) {
    return res.status(400).json({ error: 'Invalid scenario' });
  }

  currentScenario = scenario;
  scenarioStartTime = Date.now();
  
  console.log(`Scenario changed to: ${scenario}`);
  
  broadcast({
    type: 'scenario_changed',
    data: { scenario }
  });

  res.json({ success: true, scenario });
});

app.post('/api/analyse', async (req, res) => {
  console.log('Manual analysis requested');
  const analysis = await analyzeWithGemini();
  lastAnalysisTime = Date.now();
  
  broadcast({
    type: 'ai_analysis',
    data: { ...analysis, timestamp: new Date().toISOString() }
  });

  res.json(analysis);
});

// Serve frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
const PORT = process.env.PORT || 8001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`WebSocket server ready`);
});
