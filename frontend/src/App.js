import { useState, useEffect, useRef, useCallback } from "react";
import "@/App.css";
import Chart from 'chart.js/auto';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Threshold definitions
const thresholds = {
  cpuUsage: { warn: 70, critical: 90 },
  memoryUsage: { warn: 70, critical: 85 },
  errorRate: { warn: 5, critical: 10 },
  diskUsage: { warn: 80, critical: 90 },
  dbResponseTime: { warn: 1000, critical: 2000 },
  requestsPerSecond: { warn: 50, critical: 20 },
  activeConnections: { warn: 180, critical: 200 }
};

const MAX_DATA_POINTS = 60;
const MAX_LOGS = 100;

function App() {
  // State
  const [connected, setConnected] = useState(false);
  const [currentScenario, setCurrentScenario] = useState('none');
  const [metrics, setMetrics] = useState({
    cpuUsage: '--',
    memoryUsage: '--',
    requestsPerSecond: '--',
    errorRate: '--',
    diskUsage: '--',
    dbResponseTime: '--',
    activeConnections: '--'
  });
  const [logs, setLogs] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [analysisTime, setAnalysisTime] = useState('');
  const [isAnalysing, setIsAnalysing] = useState(false);

  // Refs
  const wsRef = useRef(null);
  const logsContainerRef = useRef(null);
  const cpuMemoryChartRef = useRef(null);
  const errorChartRef = useRef(null);
  const dbChartRef = useRef(null);
  const chartInstancesRef = useRef({ cpuMemory: null, error: null, db: null });
  const chartDataRef = useRef({ labels: [], cpu: [], memory: [], error: [], db: [] });

  // Initialize charts
  const initCharts = useCallback(() => {
    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            color: '#8b949e',
            font: { size: 10 },
            boxWidth: 12
          }
        }
      },
      scales: {
        x: { display: false },
        y: {
          grid: { color: 'rgba(48, 54, 61, 0.5)' },
          ticks: { color: '#8b949e', font: { size: 10 } }
        }
      }
    };

    if (cpuMemoryChartRef.current) {
      chartInstancesRef.current.cpuMemory = new Chart(cpuMemoryChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [
            {
              label: 'CPU',
              data: [],
              borderColor: '#58a6ff',
              backgroundColor: 'rgba(88, 166, 255, 0.1)',
              fill: true,
              tension: 0.3,
              borderWidth: 2,
              pointRadius: 0
            },
            {
              label: 'Memory',
              data: [],
              borderColor: '#a371f7',
              backgroundColor: 'rgba(163, 113, 247, 0.1)',
              fill: true,
              tension: 0.3,
              borderWidth: 2,
              pointRadius: 0
            }
          ]
        },
        options: { ...chartOptions, scales: { ...chartOptions.scales, y: { ...chartOptions.scales.y, max: 100 } } }
      });
    }

    if (errorChartRef.current) {
      chartInstancesRef.current.error = new Chart(errorChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: 'Error Rate %',
            data: [],
            borderColor: '#f85149',
            backgroundColor: 'rgba(248, 81, 73, 0.1)',
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 0
          }]
        },
        options: chartOptions
      });
    }

    if (dbChartRef.current) {
      chartInstancesRef.current.db = new Chart(dbChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: 'Response Time (ms)',
            data: [],
            borderColor: '#d29922',
            backgroundColor: 'rgba(210, 153, 34, 0.1)',
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 0
          }]
        },
        options: chartOptions
      });
    }
  }, []);

  // Update charts with new data
  const updateCharts = useCallback((data) => {
    const timeLabel = new Date(data.timestamp).toLocaleTimeString();
    chartDataRef.current.labels.push(timeLabel);
    chartDataRef.current.cpu.push(data.cpuUsage);
    chartDataRef.current.memory.push(data.memoryUsage);
    chartDataRef.current.error.push(data.errorRate);
    chartDataRef.current.db.push(data.dbResponseTime);

    // Trim data
    if (chartDataRef.current.labels.length > MAX_DATA_POINTS) {
      chartDataRef.current.labels.shift();
      chartDataRef.current.cpu.shift();
      chartDataRef.current.memory.shift();
      chartDataRef.current.error.shift();
      chartDataRef.current.db.shift();
    }

    // Update CPU/Memory chart
    if (chartInstancesRef.current.cpuMemory) {
      chartInstancesRef.current.cpuMemory.data.labels = chartDataRef.current.labels;
      chartInstancesRef.current.cpuMemory.data.datasets[0].data = chartDataRef.current.cpu;
      chartInstancesRef.current.cpuMemory.data.datasets[1].data = chartDataRef.current.memory;
      chartInstancesRef.current.cpuMemory.update('none');
    }

    // Update Error chart
    if (chartInstancesRef.current.error) {
      chartInstancesRef.current.error.data.labels = chartDataRef.current.labels;
      chartInstancesRef.current.error.data.datasets[0].data = chartDataRef.current.error;
      chartInstancesRef.current.error.update('none');
    }

    // Update DB chart
    if (chartInstancesRef.current.db) {
      chartInstancesRef.current.db.data.labels = chartDataRef.current.labels;
      chartInstancesRef.current.db.data.datasets[0].data = chartDataRef.current.db;
      chartInstancesRef.current.db.update('none');
    }
  }, []);

  // WebSocket connection
  useEffect(() => {
    initCharts();

    const connectWebSocket = () => {
      const wsUrl = BACKEND_URL.replace('https://', 'wss://').replace('http://', 'ws://') + '/api/ws';
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        setConnected(true);
        console.log('WebSocket connected');
      };

      wsRef.current.onclose = () => {
        setConnected(false);
        console.log('WebSocket disconnected, reconnecting...');
        setTimeout(connectWebSocket, 3000);
      };

      wsRef.current.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

      wsRef.current.onmessage = (event) => {
        const message = JSON.parse(event.data);
        handleMessage(message);
      };
    };

    const handleMessage = (message) => {
      switch (message.type) {
        case 'metrics':
          setMetrics(message.data);
          updateCharts(message.data);
          break;
        case 'log':
          setLogs(prev => {
            const newLogs = [message.data, ...prev];
            return newLogs.slice(0, MAX_LOGS);
          });
          break;
        case 'ai_analysis':
          setAnalysis(message.data);
          setAnalysisTime(message.data.timestamp ? new Date(message.data.timestamp).toLocaleTimeString() : '');
          setIsAnalysing(false);
          break;
        case 'scenario_changed':
          setCurrentScenario(message.data.scenario);
          break;
        default:
          break;
      }
    };

    connectWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      // Cleanup charts
      Object.values(chartInstancesRef.current).forEach(chart => {
        if (chart) chart.destroy();
      });
    };
  }, [initCharts, updateCharts]);

  // Auto-scroll logs
  useEffect(() => {
    if (logsContainerRef.current) {
      logsContainerRef.current.scrollTop = 0;
    }
  }, [logs]);

  // API calls
  const injectScenario = async (scenario) => {
    try {
      await fetch(`${BACKEND_URL}/api/inject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario })
      });
    } catch (error) {
      console.error('Failed to inject scenario:', error);
    }
  };

  const triggerAnalysis = async () => {
    if (isAnalysing) return;
    setIsAnalysing(true);
    try {
      await fetch(`${BACKEND_URL}/api/analyse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (error) {
      console.error('Failed to trigger analysis:', error);
      setIsAnalysing(false);
    }
  };

  // Helper functions
  const getMetricStatus = (metric, value) => {
    if (value === '--') return '';
    const thresh = thresholds[metric];
    if (!thresh) return 'status-green';
    
    if (metric === 'requestsPerSecond') {
      // Inverse - lower is worse
      if (value <= thresh.critical) return 'status-red';
      if (value <= thresh.warn) return 'status-yellow';
      return 'status-green';
    }
    
    if (value >= thresh.critical) return 'status-red';
    if (value >= thresh.warn) return 'status-yellow';
    return 'status-green';
  };

  const getSeverityClass = (severity) => {
    const classes = {
      critical: 'severity-critical',
      high: 'severity-high',
      medium: 'severity-medium',
      low: 'severity-low'
    };
    return classes[severity] || 'severity-unknown';
  };

  const getSeverityIcon = (severity) => {
    const icons = {
      critical: 'fa-exclamation-circle',
      high: 'fa-exclamation-triangle',
      medium: 'fa-info-circle',
      low: 'fa-check-circle'
    };
    return icons[severity] || 'fa-question-circle';
  };

  const scenarioLabels = {
    memory_leak: 'Memory Leak',
    db_timeout: 'DB Timeout',
    api_failure: 'API Failure',
    disk_full: 'Disk Full',
    deployment_regression: 'Deployment Regression'
  };

  return (
    <div className="dashboard">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="app-title">
          <i className="fas fa-bolt"></i>
          Production Failure Analyser
        </div>
        <div className="status-section">
          <div className="connection-status">
            <span className={`status-dot ${connected ? 'connected' : ''}`}></span>
            <span>{connected ? 'Connected' : 'Disconnected'}</span>
          </div>
          <div className={`scenario-badge ${currentScenario !== 'none' ? 'active' : ''}`}>
            {currentScenario === 'none' ? 'No Active Scenario' : `Active: ${scenarioLabels[currentScenario] || currentScenario}`}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-container">
        {/* Left Column */}
        <div className="left-column">
          {/* Metrics Panel */}
          <div className="panel metrics-panel">
            <div className="panel-header">
              <div className="panel-title">
                <i className="fas fa-chart-line"></i>
                Live Metrics
              </div>
            </div>
            <div className="panel-content">
              <div className="metrics-grid">
                <div className={`metric-card ${getMetricStatus('cpuUsage', metrics.cpuUsage)}`} data-testid="metric-cpu">
                  <div className="metric-label">CPU Usage</div>
                  <div className="metric-value"><span>{metrics.cpuUsage}</span><span className="metric-unit">%</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('memoryUsage', metrics.memoryUsage)}`} data-testid="metric-memory">
                  <div className="metric-label">Memory Usage</div>
                  <div className="metric-value"><span>{metrics.memoryUsage}</span><span className="metric-unit">%</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('requestsPerSecond', metrics.requestsPerSecond)}`} data-testid="metric-rps">
                  <div className="metric-label">Requests/sec</div>
                  <div className="metric-value"><span>{metrics.requestsPerSecond}</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('errorRate', metrics.errorRate)}`} data-testid="metric-error">
                  <div className="metric-label">Error Rate</div>
                  <div className="metric-value"><span>{metrics.errorRate}</span><span className="metric-unit">%</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('diskUsage', metrics.diskUsage)}`} data-testid="metric-disk">
                  <div className="metric-label">Disk Usage</div>
                  <div className="metric-value"><span>{metrics.diskUsage}</span><span className="metric-unit">%</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('dbResponseTime', metrics.dbResponseTime)}`} data-testid="metric-db">
                  <div className="metric-label">DB Response</div>
                  <div className="metric-value"><span>{metrics.dbResponseTime}</span><span className="metric-unit">ms</span></div>
                </div>
                <div className={`metric-card ${getMetricStatus('activeConnections', metrics.activeConnections)}`} data-testid="metric-connections">
                  <div className="metric-label">Connections</div>
                  <div className="metric-value"><span>{metrics.activeConnections}</span></div>
                </div>
              </div>

              {/* Charts */}
              <div className="charts-grid">
                <div className="chart-container">
                  <div className="chart-title">CPU & Memory Usage</div>
                  <div className="chart-wrapper">
                    <canvas ref={cpuMemoryChartRef}></canvas>
                  </div>
                </div>
                <div className="chart-container">
                  <div className="chart-title">Error Rate</div>
                  <div className="chart-wrapper">
                    <canvas ref={errorChartRef}></canvas>
                  </div>
                </div>
                <div className="chart-container">
                  <div className="chart-title">DB Response Time</div>
                  <div className="chart-wrapper">
                    <canvas ref={dbChartRef}></canvas>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Logs Panel */}
          <div className="panel logs-panel">
            <div className="panel-header">
              <div className="panel-title">
                <i className="fas fa-terminal"></i>
                System Logs
              </div>
              <span className="log-count">{logs.length} entries</span>
            </div>
            <div className="panel-content">
              <div className="logs-container" ref={logsContainerRef} data-testid="logs-container">
                {logs.map((log, index) => (
                  <div key={index} className="log-entry">
                    <span className="log-timestamp">{new Date(log.timestamp).toLocaleTimeString()}</span>
                    <span className={`log-level ${log.level}`}>{log.level}</span>
                    <span className="log-service">[{log.service}]</span>
                    <span className="log-message">{log.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column - AI Analysis */}
        <div className="right-column">
          <div className="panel ai-panel">
            <div className="panel-header">
              <div className="panel-title">
                <i className="fas fa-brain"></i>
                AI Analysis
              </div>
              {analysisTime && <span className="analysis-time">Last updated: {analysisTime}</span>}
            </div>
            <div className="ai-content" data-testid="ai-analysis">
              {!analysis ? (
                <div className="analysis-waiting">
                  <i className="fas fa-satellite-dish"></i>
                  <p>Monitoring for anomalies...</p>
                  <p className="waiting-subtitle">Analysis will trigger automatically when thresholds are breached</p>
                </div>
              ) : (
                <div className="analysis-result">
                  <span className={`severity-badge ${getSeverityClass(analysis.severity)}`}>
                    <i className={`fas ${getSeverityIcon(analysis.severity)}`}></i>
                    {analysis.severity || 'Unknown'}
                  </span>

                  <div className="analysis-section">
                    <div className="section-label">Root Cause</div>
                    <div className="section-content">{analysis.rootCause || 'Unable to determine'}</div>
                  </div>

                  <div className="analysis-section">
                    <div className="section-label">Evidence</div>
                    <div className="section-content">
                      <ul>
                        {(analysis.evidence || []).map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    </div>
                  </div>

                  <div className="analysis-section">
                    <div className="section-label">Immediate Actions</div>
                    <div className="section-content">
                      <ul>
                        {(analysis.immediateActions || []).map((a, i) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                  </div>

                  <div className="analysis-section">
                    <div className="section-label">Affected Components</div>
                    <div className="section-content">
                      <div className="affected-tags">
                        {(analysis.affectedComponents || []).map((c, i) => (
                          <span key={i} className="affected-tag">{c}</span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="analysis-section">
                    <div className="section-label">Estimated Impact</div>
                    <div className="section-content">{analysis.estimatedImpact || 'Impact assessment unavailable'}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Controls */}
      <footer className="bottom-bar">
        <div className="controls-container">
          <div className="failure-buttons">
            <button 
              className={`inject-btn ${currentScenario === 'memory_leak' ? 'active' : ''}`}
              onClick={() => injectScenario('memory_leak')}
              data-testid="inject-memory-leak"
            >
              <i className="fas fa-memory"></i>
              Memory Leak
            </button>
            <button 
              className={`inject-btn ${currentScenario === 'db_timeout' ? 'active' : ''}`}
              onClick={() => injectScenario('db_timeout')}
              data-testid="inject-db-timeout"
            >
              <i className="fas fa-database"></i>
              DB Timeout
            </button>
            <button 
              className={`inject-btn ${currentScenario === 'api_failure' ? 'active' : ''}`}
              onClick={() => injectScenario('api_failure')}
              data-testid="inject-api-failure"
            >
              <i className="fas fa-plug"></i>
              API Failure
            </button>
            <button 
              className={`inject-btn ${currentScenario === 'disk_full' ? 'active' : ''}`}
              onClick={() => injectScenario('disk_full')}
              data-testid="inject-disk-full"
            >
              <i className="fas fa-hdd"></i>
              Disk Full
            </button>
            <button 
              className={`inject-btn ${currentScenario === 'deployment_regression' ? 'active' : ''}`}
              onClick={() => injectScenario('deployment_regression')}
              data-testid="inject-deployment"
            >
              <i className="fas fa-code-branch"></i>
              Deployment Regression
            </button>
          </div>
          <div className="action-buttons">
            <button className="resolve-btn" onClick={() => injectScenario('none')} data-testid="resolve-all">
              <i className="fas fa-check-circle"></i>
              Resolve All
            </button>
            <button 
              className="analyse-btn" 
              onClick={triggerAnalysis} 
              disabled={isAnalysing}
              data-testid="analyse-btn"
            >
              {isAnalysing ? (
                <>
                  <span className="spinner"></span>
                  Analysing...
                </>
              ) : (
                <>
                  <i className="fas fa-robot"></i>
                  Analyse Now
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
