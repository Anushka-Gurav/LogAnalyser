# LogAnalyser: AI-Powered Production Failure Analyser

A real-time dashboard that simulates a running production service, lets you break it on purpose, and uses an AI model to explain what went wrong and how to fix it.

You can also upload your own log files (PDF, TXT, LOG) or graph screenshots and get the same kind of structured analysis.

> **Note:** This is a self-contained demo. The metrics and logs are simulated by the backend; nothing is collected from a real system.

---

## Features

- **Live metrics** updated every 2 seconds over WebSocket:
  CPU, memory, requests per second, error rate, disk usage, DB response time and active connections.
- **Live log stream** with realistic `INFO`, `WARN` and `ERROR` entries from services such as `api-gateway`, `db-pool` and `auth-service`.
- **Five failure scenarios** you can inject with one click:
  | Scenario | What happens |
  | --- | --- |
  | `memory_leak` | Memory climbs steadily, OOM errors appear |
  | `db_timeout` | DB latency and connections spike, queries time out |
  | `api_failure` | Error rate rises, throughput drops, 500/503 errors |
  | `disk_full` | Disk usage hits ~99%, `ENOSPC` errors appear |
  | `deployment_regression` | Errors and latency rise after a "bad deploy" |
- **AI analysis** (Groq, `llama-3.3-70b-versatile`) that returns:
  - whether an error exists
  - description and severity (`critical`, `high`, `medium`, `low` or `healthy`)
  - recommended fix steps
  - affected components, root cause and estimated impact
- **Automatic analysis** when a threshold is crossed (memory > 85%, error rate > 10%, DB time > 2000 ms, disk > 90%, CPU > 90%), with a 30-second cooldown. You can also trigger analysis manually.
- **File upload analysis:**
  - Logs: `.pdf`, `.txt`, `.log` (text is extracted, and the first 8,000 characters are analysed)
  - Graph images: `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, plus a short description of what the graph shows
- **Dark dashboard UI** with colour-coded metrics (green / yellow / red) and real-time Chart.js graphs.
- Two tabs: **Dashboard** and **Upload & Analyze**.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Backend | Python, FastAPI, WebSockets, Uvicorn |
| AI | Groq API (`llama-3.3-70b-versatile`) |
| File handling | PyPDF2 (PDF text extraction), Pillow (image info) |
| Frontend | React, Chart.js, Tailwind CSS, shadcn/ui |

---

## Project Structure

```
LogAnalyser/
├── backend/
│   ├── server.py          # FastAPI backend (main, full-featured version)
│   ├── server.js          # Alternative Node.js backend (Gemini, limited endpoints)
│   ├── requirements.txt   # Python dependencies
│   └── public/index.html  # Standalone page served at "/"
├── frontend/
│   ├── src/App.js         # Dashboard and upload UI
│   ├── package.json
│   └── ...
├── memory/PRD.md          # Product requirements and notes
├── test_reports/          # Test run reports
├── backend_test.py        # Backend API tests
└── README.md
```

---

## Getting Started

### Prerequisites

- Python 3.10+
- Node.js 18+ and npm (or yarn)
- A free [Groq API key](https://console.groq.com/keys)

### 1. Clone the repository

```bash
git clone https://github.com/Anushka-Gurav/LogAnalyser.git
cd LogAnalyser
```

### 2. Set up the backend

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate

pip install -r requirements.txt
```

Create a file named `backend/.env`:

```env
GROQ_API_KEY=your_groq_api_key_here
```

Start the server:

```bash
python server.py
```

The API runs at **http://localhost:8001**.

> **Heads up:** `server.py` currently uses hardcoded paths (`/app/backend/uploads` and `/app/backend/public/index.html`). If you get a path error when running locally, change them to relative paths, for example:
> ```python
> os.makedirs('uploads', exist_ok=True)
> ...
> return FileResponse('public/index.html')
> ```

### 3. Set up the frontend

In a new terminal:

```bash
cd frontend
npm install
```

Create a file named `frontend/.env`:

```env
REACT_APP_BACKEND_URL=http://localhost:8001
```

Start the app:

```bash
npm start
```

Open **http://localhost:3000** in your browser.

---

## How to Use

1. **Watch the dashboard.** Metrics and logs stream in live and should stay healthy at first.
2. **Inject a failure.** Pick a scenario (for example *Memory Leak*) and watch the metrics degrade and error logs appear.
3. **Get AI analysis.** The AI runs automatically once a threshold is breached, or press the analyse button to run it manually.
4. **Analyse your own data.** Open the **Upload & Analyze** tab, upload a log file or a graph image, and read the AI's findings.
5. **Reset.** Inject the `none` scenario to return the system to a healthy state.

If `GROQ_API_KEY` is missing, the dashboard still works, but AI analysis returns an "AI analysis unavailable" message.

---

## API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/inject` | Inject a failure scenario. Body: `{"scenario": "memory_leak"}` (or `db_timeout`, `api_failure`, `disk_full`, `deployment_regression`, `none`) |
| `POST` | `/api/analyse` | Run AI analysis on the current metrics and logs |
| `POST` | `/api/upload-logs` | Upload a log file (`multipart/form-data`, field `file`) |
| `POST` | `/api/upload-graph` | Upload a graph image (field `file`, optional `description`) |
| `WS` | `/api/ws` | WebSocket stream of `metrics`, `log`, `ai_analysis` and `scenario_changed` events |

### Example AI response

```json
{
  "hasError": true,
  "description": "Memory usage is climbing steadily and OutOfMemoryError appears in the logs.",
  "severity": "critical",
  "recommendation": [
    "Step 1: Capture a heap dump from the affected service",
    "Step 2: Identify objects that are not being released",
    "Step 3: Increase memory limits temporarily and deploy a fix"
  ],
  "affectedComponents": ["memory-manager", "container-runtime"],
  "rootCause": "A memory leak is preventing garbage collection from reclaiming heap space.",
  "estimatedImpact": "The container will be OOM-killed, causing service downtime."
}
```

---

## Known Limitations

- Metrics and logs are **simulated**, not read from a real production system.
- Graph image analysis relies on the **text description** you provide. The image itself is not yet interpreted by a vision model (only its size and format are read).
- Analysis results are not stored; they are only streamed live to the dashboard.

---

## Roadmap

- [ ] Vision model support for real graph-image analysis
- [ ] Store history of past analyses
- [ ] Configurable alert thresholds
- [ ] Export analysis reports as PDF
- [ ] Connect to real metrics sources instead of simulated data

---

## Author

**Anushka Gurav**
GitHub: [@Anushka-Gurav](https://github.com/Anushka-Gurav)
