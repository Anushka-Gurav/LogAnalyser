"""
Production Failure Analyser - FastAPI Backend
Real-time metrics simulation with AI-powered analysis using Groq API
Like Prometheus + Grafana with AI analysis capabilities
"""
import os
import json
import asyncio
import random
import base64
import io
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, UploadFile, File, Form
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from groq import Groq
import PyPDF2
from PIL import Image

load_dotenv()

# Groq API Configuration
GROQ_API_KEY = os.environ.get('GROQ_API_KEY', '')

# Initialize Groq client
groq_client = None
if GROQ_API_KEY:
    try:
        groq_client = Groq(api_key=GROQ_API_KEY)
        print('Groq API initialized successfully')
    except Exception as e:
        print(f'Failed to initialize Groq API: {e}')
else:
    print('GROQ_API_KEY not found. AI features disabled.')

# State
current_scenario = 'none'
scenario_start_time = 0
last_analysis_time = 0
ANALYSIS_COOLDOWN = 30  # seconds
recent_logs: List[Dict[str, Any]] = []
MAX_LOGS = 20

# WebSocket connection manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.append(connection)
        for conn in disconnected:
            self.disconnect(conn)

manager = ConnectionManager()

# Base healthy metrics
base_metrics = {
    'cpuUsage': 25,
    'memoryUsage': 45,
    'requestsPerSecond': 150,
    'errorRate': 0.5,
    'diskUsage': 55,
    'dbResponseTime': 45,
    'activeConnections': 120
}

# Log templates
log_templates = {
    'INFO': [
        {'service': 'api-gateway', 'message': 'Request processed successfully'},
        {'service': 'auth-service', 'message': 'User authentication completed'},
        {'service': 'db-pool', 'message': 'Connection acquired from pool'},
        {'service': 'cache-service', 'message': 'Cache hit for key: user_session'},
        {'service': 'load-balancer', 'message': 'Traffic distributed to backend servers'},
        {'service': 'scheduler', 'message': 'Scheduled job completed: cleanup_temp_files'},
        {'service': 'metrics-collector', 'message': 'Metrics snapshot captured'}
    ],
    'WARN': [
        {'service': 'api-gateway', 'message': 'Request latency above threshold: 850ms'},
        {'service': 'db-pool', 'message': 'Connection pool utilization at 75%'},
        {'service': 'memory-manager', 'message': 'Heap usage approaching warning threshold'},
        {'service': 'rate-limiter', 'message': 'Client approaching rate limit'},
        {'service': 'cache-service', 'message': 'Cache miss ratio increasing'}
    ],
    'ERROR': [
        {'service': 'api-gateway', 'message': 'Internal server error: 500'},
        {'service': 'auth-service', 'message': 'Authentication failed: invalid token'},
        {'service': 'db-pool', 'message': 'Connection timeout after 5000ms'}
    ]
}

# Scenario-specific error logs
scenario_logs = {
    'memory_leak': [
        {'level': 'WARN', 'service': 'memory-manager', 'message': 'GC pressure detected - frequent collections'},
        {'level': 'WARN', 'service': 'jvm-monitor', 'message': 'Old generation heap usage: 82%'},
        {'level': 'ERROR', 'service': 'memory-manager', 'message': 'OutOfMemoryError: Java heap space'},
        {'level': 'ERROR', 'service': 'container-runtime', 'message': 'Container approaching memory limit'},
        {'level': 'WARN', 'service': 'memory-manager', 'message': 'Heap dump triggered - analyzing memory leak'},
        {'level': 'ERROR', 'service': 'kubernetes', 'message': 'OOMKilled: container exceeded memory limit'}
    ],
    'db_timeout': [
        {'level': 'WARN', 'service': 'db-pool', 'message': 'Connection pool exhausted - waiting for available connection'},
        {'level': 'ERROR', 'service': 'db-pool', 'message': 'Connection timeout: unable to acquire connection after 5000ms'},
        {'level': 'ERROR', 'service': 'database', 'message': 'Query timeout exceeded: SELECT * FROM users'},
        {'level': 'WARN', 'service': 'db-pool', 'message': 'Active connections: 100/100 - pool saturated'},
        {'level': 'ERROR', 'service': 'transaction-manager', 'message': 'Transaction rollback due to timeout'},
        {'level': 'ERROR', 'service': 'db-pool', 'message': 'Database connection refused - max connections reached'}
    ],
    'api_failure': [
        {'level': 'ERROR', 'service': 'api-gateway', 'message': 'HTTP 500 Internal Server Error - /api/users'},
        {'level': 'ERROR', 'service': 'api-gateway', 'message': 'HTTP 503 Service Unavailable - upstream timeout'},
        {'level': 'ERROR', 'service': 'load-balancer', 'message': 'No healthy upstream servers available'},
        {'level': 'WARN', 'service': 'circuit-breaker', 'message': 'Circuit breaker OPEN for service: user-service'},
        {'level': 'ERROR', 'service': 'api-gateway', 'message': 'Request failed after 3 retries'},
        {'level': 'ERROR', 'service': 'health-check', 'message': 'Service health check failed: api-service'}
    ],
    'disk_full': [
        {'level': 'WARN', 'service': 'disk-monitor', 'message': 'Disk usage at 92% - approaching critical threshold'},
        {'level': 'ERROR', 'service': 'file-system', 'message': 'ENOSPC: no space left on device'},
        {'level': 'ERROR', 'service': 'log-writer', 'message': 'Failed to write log file: disk full'},
        {'level': 'ERROR', 'service': 'database', 'message': 'Write operation failed: insufficient disk space'},
        {'level': 'WARN', 'service': 'kubernetes', 'message': 'Node disk pressure detected'},
        {'level': 'ERROR', 'service': 'container-runtime', 'message': 'Container start failed: no space for layer extraction'}
    ],
    'deployment_regression': [
        {'level': 'WARN', 'service': 'api-gateway', 'message': 'New error signature detected: NullPointerException in UserService'},
        {'level': 'ERROR', 'service': 'api-gateway', 'message': 'Unhandled exception in new deployment: TypeError'},
        {'level': 'WARN', 'service': 'metrics-collector', 'message': 'P99 latency increased 40% post-deployment'},
        {'level': 'ERROR', 'service': 'feature-service', 'message': 'Feature flag evaluation failed - defaulting to off'},
        {'level': 'WARN', 'service': 'canary-analysis', 'message': 'Canary showing degraded performance vs baseline'},
        {'level': 'ERROR', 'service': 'api-gateway', 'message': 'HTTP 500 on new endpoint /api/v2/users'}
    ]
}

current_metrics = dict(base_metrics)

def fluctuate(base: float, range_val: float) -> float:
    return base + (random.random() - 0.5) * range_val

def generate_metrics() -> Dict[str, Any]:
    global current_metrics, scenario_start_time
    
    elapsed = (datetime.now(timezone.utc).timestamp() - scenario_start_time) if scenario_start_time else 0
    
    metrics = {
        'cpuUsage': min(100, max(0, fluctuate(base_metrics['cpuUsage'], 10))),
        'memoryUsage': min(100, max(0, fluctuate(base_metrics['memoryUsage'], 8))),
        'requestsPerSecond': max(0, int(fluctuate(base_metrics['requestsPerSecond'], 20))),
        'errorRate': max(0, fluctuate(base_metrics['errorRate'], 0.5)),
        'diskUsage': min(100, max(0, fluctuate(base_metrics['diskUsage'], 3))),
        'dbResponseTime': max(10, int(fluctuate(base_metrics['dbResponseTime'], 15))),
        'activeConnections': max(0, int(fluctuate(base_metrics['activeConnections'], 15)))
    }
    
    # Apply scenario effects
    if current_scenario == 'memory_leak':
        metrics['memoryUsage'] = min(98, 60 + elapsed * 2 + random.random() * 5)
        metrics['cpuUsage'] = min(85, 40 + elapsed * 0.5)
    elif current_scenario == 'db_timeout':
        metrics['dbResponseTime'] = min(8000, 500 + elapsed * 200 + random.random() * 500)
        metrics['errorRate'] = min(35, 5 + elapsed * 1.5)
        metrics['activeConnections'] = min(200, 150 + elapsed * 3)
    elif current_scenario == 'api_failure':
        metrics['errorRate'] = min(50, 15 + elapsed * 2 + random.random() * 10)
        metrics['requestsPerSecond'] = max(20, 150 - elapsed * 5)
    elif current_scenario == 'disk_full':
        metrics['diskUsage'] = min(99, 75 + elapsed * 1.5)
    elif current_scenario == 'deployment_regression':
        metrics['errorRate'] = min(25, 3 + elapsed * 1)
        metrics['dbResponseTime'] = min(2000, 100 + elapsed * 50)
        metrics['requestsPerSecond'] = max(50, 150 - elapsed * 3)
    
    # Round values
    metrics['cpuUsage'] = round(metrics['cpuUsage'], 1)
    metrics['memoryUsage'] = round(metrics['memoryUsage'], 1)
    metrics['errorRate'] = round(metrics['errorRate'], 1)
    metrics['diskUsage'] = round(metrics['diskUsage'], 1)
    metrics['dbResponseTime'] = int(metrics['dbResponseTime'])
    
    current_metrics = metrics
    return metrics

def generate_log() -> Dict[str, Any]:
    global recent_logs
    now = datetime.now(timezone.utc).isoformat()
    
    # Scenario-specific logs
    if current_scenario != 'none' and random.random() > 0.3:
        scenario_log_list = scenario_logs.get(current_scenario, [])
        if scenario_log_list:
            log = random.choice(scenario_log_list)
            log_entry = {
                'timestamp': now,
                'level': log['level'],
                'service': log['service'],
                'message': log['message']
            }
            recent_logs.append(log_entry)
            if len(recent_logs) > MAX_LOGS:
                recent_logs.pop(0)
            return log_entry
    
    # Normal logs
    levels = ['INFO', 'INFO', 'INFO', 'WARN']
    level = random.choice(levels)
    templates = log_templates[level]
    template = random.choice(templates)
    
    log_entry = {
        'timestamp': now,
        'level': level,
        'service': template['service'],
        'message': template['message']
    }
    
    recent_logs.append(log_entry)
    if len(recent_logs) > MAX_LOGS:
        recent_logs.pop(0)
    
    return log_entry

def check_thresholds(metrics: Dict[str, Any]) -> bool:
    global last_analysis_time
    now = datetime.now(timezone.utc).timestamp()
    
    if now - last_analysis_time < ANALYSIS_COOLDOWN:
        return False
    
    if (metrics['memoryUsage'] > 85 or
        metrics['errorRate'] > 10 or
        metrics['dbResponseTime'] > 2000 or
        metrics['diskUsage'] > 90 or
        metrics['cpuUsage'] > 90):
        return True
    
    return False

async def analyze_with_groq(context: str = None) -> Dict[str, Any]:
    """Analyze metrics and logs using Groq API"""
    global last_analysis_time
    
    if not groq_client:
        return {
            'hasError': False,
            'description': 'AI analysis unavailable - Groq API not configured',
            'severity': 'unknown',
            'recommendation': ['Configure GROQ_API_KEY in environment variables']
        }
    
    # Build context from current metrics and logs
    if context is None:
        log_text = '\n'.join([f"[{l['timestamp']}] {l['level']} [{l['service']}] {l['message']}" for l in recent_logs])
        context = f"""Current Metrics:
- CPU Usage: {current_metrics.get('cpuUsage', 'N/A')}%
- Memory Usage: {current_metrics.get('memoryUsage', 'N/A')}%
- Requests/sec: {current_metrics.get('requestsPerSecond', 'N/A')}
- Error Rate: {current_metrics.get('errorRate', 'N/A')}%
- Disk Usage: {current_metrics.get('diskUsage', 'N/A')}%
- DB Response Time: {current_metrics.get('dbResponseTime', 'N/A')}ms
- Active Connections: {current_metrics.get('activeConnections', 'N/A')}

Recent Logs:
{log_text}"""

    prompt = f"""You are a senior SRE (Site Reliability Engineer) analyzing production system data like Prometheus and Grafana dashboards.

Analyze the following data and determine if there are any issues or failures:

{context}

IMPORTANT: Respond ONLY with valid JSON (no markdown, no explanation outside JSON).

If there are NO errors or issues detected, respond with:
{{
  "hasError": false,
  "description": "System is operating normally. No errors or anomalies detected.",
  "severity": "healthy",
  "recommendation": []
}}

If there ARE errors or issues detected, respond with:
{{
  "hasError": true,
  "description": "Clear description of the error/issue found",
  "severity": "critical" | "high" | "medium" | "low",
  "recommendation": [
    "Step 1: First action to take",
    "Step 2: Second action to take",
    "Step 3: Third action to take"
  ],
  "affectedComponents": ["component1", "component2"],
  "rootCause": "Brief explanation of the root cause",
  "estimatedImpact": "Description of potential impact if not addressed"
}}

Be thorough but concise. Focus on actionable recommendations."""

    try:
        response = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
            max_tokens=1024
        )
        
        text = response.choices[0].message.content.strip()
        
        # Strip markdown code fences if present
        if text.startswith('```json'):
            text = text[7:]
        if text.startswith('```'):
            text = text[3:]
        if text.endswith('```'):
            text = text[:-3]
        text = text.strip()
        
        analysis = json.loads(text)
        last_analysis_time = datetime.now(timezone.utc).timestamp()
        return analysis
            
    except Exception as e:
        print(f'Groq analysis error: {e}')
        return {
            'hasError': False,
            'description': f'AI analysis failed: {str(e)}',
            'severity': 'unknown',
            'recommendation': ['Check API key', 'Retry analysis manually']
        }

def extract_text_from_pdf(file_content: bytes) -> str:
    """Extract text content from PDF file"""
    try:
        pdf_reader = PyPDF2.PdfReader(io.BytesIO(file_content))
        text = ""
        for page in pdf_reader.pages:
            text += page.extract_text() + "\n"
        return text.strip()
    except Exception as e:
        print(f"PDF extraction error: {e}")
        return ""

def analyze_image_for_metrics(file_content: bytes) -> str:
    """Analyze image and extract description for metric patterns"""
    try:
        img = Image.open(io.BytesIO(file_content))
        # Get image info
        width, height = img.size
        mode = img.mode
        
        # For now, return image metadata - in production, you'd use vision API
        return f"Image uploaded: {width}x{height} pixels, mode: {mode}. Graph/chart image detected for analysis."
    except Exception as e:
        print(f"Image analysis error: {e}")
        return "Unable to process image"

# Background tasks
async def metrics_broadcaster():
    while True:
        try:
            metrics = generate_metrics()
            await manager.broadcast({
                'type': 'metrics',
                'data': {**metrics, 'timestamp': datetime.now(timezone.utc).isoformat()}
            })
            
            # Check thresholds for auto-analysis
            if check_thresholds(metrics):
                print('Threshold breach detected, triggering AI analysis...')
                analysis = await analyze_with_groq()
                await manager.broadcast({
                    'type': 'ai_analysis',
                    'data': {**analysis, 'timestamp': datetime.now(timezone.utc).isoformat()}
                })
        except Exception as e:
            print(f'Metrics broadcast error: {e}')
        
        await asyncio.sleep(2)

async def log_broadcaster():
    while True:
        try:
            log = generate_log()
            await manager.broadcast({
                'type': 'log',
                'data': log
            })
        except Exception as e:
            print(f'Log broadcast error: {e}')
        
        await asyncio.sleep(2)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    asyncio.create_task(metrics_broadcaster())
    asyncio.create_task(log_broadcaster())
    print('Background tasks started')
    yield
    # Shutdown
    print('Shutting down...')

# FastAPI app
app = FastAPI(title='Production Failure Analyser', lifespan=lifespan)

# Ensure upload directory exists
os.makedirs('/app/backend/uploads', exist_ok=True)

# Pydantic models
class InjectRequest(BaseModel):
    scenario: str

# REST endpoints
@app.get('/api/health')
async def health_check():
    return {'status': 'ok'}

@app.post('/api/inject')
async def inject_scenario(request: InjectRequest):
    global current_scenario, scenario_start_time
    
    valid_scenarios = ['memory_leak', 'db_timeout', 'api_failure', 'disk_full', 'deployment_regression', 'none']
    
    if request.scenario not in valid_scenarios:
        raise HTTPException(status_code=400, detail='Invalid scenario')
    
    current_scenario = request.scenario
    scenario_start_time = datetime.now(timezone.utc).timestamp()
    
    print(f'Scenario changed to: {request.scenario}')
    
    await manager.broadcast({
        'type': 'scenario_changed',
        'data': {'scenario': request.scenario}
    })
    
    return {'success': True, 'scenario': request.scenario}

@app.post('/api/analyse')
async def manual_analyse():
    """Manual analysis trigger for current metrics and logs"""
    print('Manual analysis requested')
    analysis = await analyze_with_groq()
    
    await manager.broadcast({
        'type': 'ai_analysis',
        'data': {**analysis, 'timestamp': datetime.now(timezone.utc).isoformat()}
    })
    
    return analysis

@app.post('/api/upload-logs')
async def upload_and_analyze_logs(file: UploadFile = File(...)):
    """Upload log file (PDF or text) for analysis"""
    if not file:
        raise HTTPException(status_code=400, detail='No file uploaded')
    
    content = await file.read()
    filename = file.filename.lower()
    
    extracted_text = ""
    
    if filename.endswith('.pdf'):
        extracted_text = extract_text_from_pdf(content)
        if not extracted_text:
            raise HTTPException(status_code=400, detail='Could not extract text from PDF')
    elif filename.endswith(('.txt', '.log')):
        extracted_text = content.decode('utf-8', errors='ignore')
    else:
        raise HTTPException(status_code=400, detail='Unsupported file type. Use PDF, TXT, or LOG files.')
    
    # Analyze the extracted logs
    analysis = await analyze_with_groq(f"Uploaded Log File Content:\n{extracted_text[:8000]}")
    
    # Broadcast the analysis
    await manager.broadcast({
        'type': 'ai_analysis',
        'data': {
            **analysis, 
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'source': 'uploaded_file',
            'filename': file.filename
        }
    })
    
    return {
        'success': True,
        'filename': file.filename,
        'analysis': analysis
    }

@app.post('/api/upload-graph')
async def upload_and_analyze_graph(file: UploadFile = File(...), description: str = Form(default="")):
    """Upload graph/chart image for analysis"""
    if not file:
        raise HTTPException(status_code=400, detail='No file uploaded')
    
    content = await file.read()
    filename = file.filename.lower()
    
    if not filename.endswith(('.png', '.jpg', '.jpeg', '.gif', '.webp')):
        raise HTTPException(status_code=400, detail='Unsupported image type. Use PNG, JPG, or GIF.')
    
    # Get image info
    image_info = analyze_image_for_metrics(content)
    
    # Build context for analysis
    context = f"""Graph/Chart Analysis Request:
    
Image Information: {image_info}

User Description of the graph: {description if description else 'No description provided'}

Based on the user's description of what the graph shows, analyze for any anomalies or issues.
Common patterns to look for:
- Sudden spikes in metrics (CPU, memory, error rates)
- Gradual upward trends (memory leaks, disk filling)
- Flat lines that should have variation (service down)
- Unusual patterns compared to baseline

If the user hasn't described specific issues, assume the graph shows normal patterns."""
    
    analysis = await analyze_with_groq(context)
    
    # Broadcast the analysis
    await manager.broadcast({
        'type': 'ai_analysis',
        'data': {
            **analysis, 
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'source': 'uploaded_graph',
            'filename': file.filename
        }
    })
    
    return {
        'success': True,
        'filename': file.filename,
        'analysis': analysis
    }

# WebSocket endpoint
@app.websocket('/api/ws')
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    print('Client connected')
    
    # Send current state
    await websocket.send_json({
        'type': 'scenario_changed',
        'data': {'scenario': current_scenario}
    })
    
    try:
        while True:
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
            except asyncio.TimeoutError:
                pass
    except WebSocketDisconnect:
        manager.disconnect(websocket)
        print('Client disconnected')
    except Exception as e:
        manager.disconnect(websocket)
        print(f'WebSocket error: {e}')

# Serve frontend
@app.get('/')
async def serve_frontend():
    return FileResponse('/app/backend/public/index.html')

if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='0.0.0.0', port=8001)
