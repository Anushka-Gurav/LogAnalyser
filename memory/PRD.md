# Production Failure Analyser - PRD

## Original Problem Statement
Build a complete AI-Powered Production Failure Analyser dashboard like Prometheus + Grafana that:
- Simulates a running production service
- Allows users to inject failure scenarios
- Allows users to upload log PDFs and graph images for analysis
- Uses Groq API (llama-3.3-70b-versatile) to automatically analyze metrics and logs
- Delivers: Description of error, Severity, Recommendations
- Detects "No errors" when system is healthy

## Tech Stack
- **Backend**: FastAPI (Python) with WebSocket support
- **Frontend**: React with Chart.js for visualization
- **AI**: Groq API (llama-3.3-70b-versatile model)
- **Real-time**: WebSocket for live metrics and log streaming
- **Charts**: Chart.js via npm package
- **File Processing**: PyPDF2 for PDF extraction, Pillow for images

## User Personas
1. **DevOps Engineer**: Monitors production systems, uploads logs for analysis
2. **SRE**: Wants to understand failure patterns and root causes
3. **Developer**: Tests deployment scenarios before production

## Core Requirements (Static)
1. Real-time metrics simulation (7 metrics every 2 seconds)
2. Log simulation with realistic error patterns
3. 5 pre-built failure scenarios
4. Auto-trigger AI analysis on threshold breach
5. Manual analysis trigger button
6. File upload for log PDFs and graph images
7. AI analysis output format:
   - hasError: true/false
   - description: Error description
   - severity: critical/high/medium/low/healthy
   - recommendation: Array of solution steps

## What's Been Implemented
### April 9, 2026
- [x] FastAPI backend with WebSocket support
- [x] Groq API integration (llama-3.3-70b-versatile)
- [x] 7 real-time metrics: CPU, Memory, RPS, Error Rate, Disk, DB Response, Connections
- [x] 5 failure scenarios: memory_leak, db_timeout, api_failure, disk_full, deployment_regression
- [x] Prometheus/Grafana-like dark theme UI
- [x] Two tabs: Dashboard and Upload & Analyze
- [x] Log file upload (PDF, TXT, LOG)
- [x] Graph image upload with description field
- [x] AI analysis with structured output format
- [x] Color-coded metrics (green/yellow/red)
- [x] Real-time charts with Chart.js

## API Endpoints
- `GET /api/health` - Health check
- `POST /api/inject` - Inject failure scenario
- `POST /api/analyse` - Trigger manual AI analysis
- `POST /api/upload-logs` - Upload and analyze log files
- `POST /api/upload-graph` - Upload and analyze graph images
- `WS /api/ws` - WebSocket for real-time updates

## AI Analysis Response Format
```json
{
  "hasError": true/false,
  "description": "Clear description of the issue",
  "severity": "critical|high|medium|low|healthy",
  "recommendation": ["Step 1", "Step 2", "Step 3"],
  "affectedComponents": ["component1", "component2"],
  "rootCause": "Root cause explanation",
  "estimatedImpact": "Impact description"
}
```

## Next Tasks
1. Add vision API support for actual graph image analysis
2. Implement historical analysis storage
3. Add alerting rules configuration
4. Export analysis reports as PDF
