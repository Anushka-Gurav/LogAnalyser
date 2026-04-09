# Production Failure Analyser - PRD

## Original Problem Statement
Build a complete AI-Powered Production Failure Analyser dashboard that simulates a running production service, lets users inject failure scenarios, and uses the Gemini API to automatically analyse metrics and logs — delivering severity, root cause, evidence, and recommended actions.

## Tech Stack
- **Backend**: FastAPI (Python) with WebSocket support
- **Frontend**: React with Chart.js for visualization
- **AI**: Google Gemini API (gemini-2.0-flash model)
- **Real-time**: WebSocket for live metrics and log streaming
- **Charts**: Chart.js via npm package

## User Personas
1. **DevOps Engineer**: Monitors production systems, needs quick incident analysis
2. **SRE**: Wants to understand failure patterns and root causes
3. **Developer**: Tests deployment scenarios before production

## Core Requirements (Static)
1. Real-time metrics simulation (7 metrics every 2 seconds)
2. Log simulation with realistic error patterns
3. 5 pre-built failure scenarios
4. Auto-trigger AI analysis on threshold breach
5. Manual analysis trigger button
6. Color-coded metric status indicators
7. Real-time charts for key metrics

## What's Been Implemented
### April 9, 2026
- [x] FastAPI backend with WebSocket support
- [x] 7 real-time metrics: CPU, Memory, RPS, Error Rate, Disk, DB Response, Connections
- [x] 5 failure scenarios: memory_leak, db_timeout, api_failure, disk_full, deployment_regression
- [x] Realistic log simulation with scenario-specific error messages
- [x] Auto-trigger AI analysis when thresholds breached (30s cooldown)
- [x] Gemini API integration (gemini-2.0-flash model)
- [x] React dashboard with Chart.js charts
- [x] Color-coded metrics (green/yellow/red)
- [x] System Logs panel with formatted entries
- [x] Failure injection buttons
- [x] Resolve All button
- [x] Analyse Now manual trigger
- [x] Connection status indicator
- [x] Active scenario badge

## API Endpoints
- `GET /api/health` - Health check
- `POST /api/inject` - Inject failure scenario `{"scenario": "memory_leak"}`
- `POST /api/analyse` - Trigger manual AI analysis
- `WS /api/ws` - WebSocket for real-time updates

## WebSocket Message Types
- `metrics` - Real-time metric data
- `log` - System log entries
- `ai_analysis` - AI analysis results
- `scenario_changed` - Scenario change notifications

## Prioritized Backlog

### P0 (Critical) - DONE
- [x] Core metrics simulation
- [x] WebSocket real-time updates
- [x] Failure scenario injection
- [x] Basic UI with charts

### P1 (High Priority) - DONE
- [x] AI analysis integration
- [x] Auto-trigger on threshold breach
- [x] Log simulation with realistic messages

### P2 (Nice to Have)
- [ ] Historical metrics storage
- [ ] Multiple dashboard views
- [ ] Custom threshold configuration
- [ ] Export analysis reports

## Next Tasks
1. Add historical metrics persistence (MongoDB)
2. Implement custom threshold configuration UI
3. Add email/Slack notifications on critical alerts
4. Create deployment regression detection ML model
