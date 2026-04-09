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
  const [uploadStatus, setUploadStatus] = useState('');
  const [graphDescription, setGraphDescription] = useState('');
  const [activeTab, setActiveTab] = useState('dashboard');

  // Refs
  const wsRef = useRef(null);
  const logsContainerRef = useRef(null);
  const cpuMemoryChartRef = useRef(null);
  const errorChartRef = useRef(null);
  const dbChartRef = useRef(null);
  const chartInstancesRef = useRef({ cpuMemory: null, error: null, db: null });
  const chartDataRef = useRef({ labels: [], cpu: [], memory: [], error: [], db: [] });
  const logFileInputRef = useRef(null);
  const graphFileInputRef = useRef(null);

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

    if (cpuMemoryChartRef.current && !chartInstancesRef.current.cpuMemory) {
      chartInstancesRef.current.cpuMemory = new Chart(cpuMemoryChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [
            {
              label: 'CPU',
              data: [],
              borderColor: '#ff6b35',
              backgroundColor: 'rgba(255, 107, 53, 0.1)',
              fill: true,
              tension: 0.4,
              borderWidth: 2,
              pointRadius: 0
            },
            {
              label: 'Memory',
              data: [],
              borderColor: '#7c3aed',
              backgroundColor: 'rgba(124, 58, 237, 0.1)',
              fill: true,
              tension: 0.4,
              borderWidth: 2,
              pointRadius: 0
            }
          ]
        },
        options: { ...chartOptions, scales: { ...chartOptions.scales, y: { ...chartOptions.scales.y, max: 100 } } }
      });
    }

    if (errorChartRef.current && !chartInstancesRef.current.error) {
      chartInstancesRef.current.error = new Chart(errorChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: 'Error Rate %',
            data: [],
            borderColor: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0
          }]
        },
        options: chartOptions
      });
    }

    if (dbChartRef.current && !chartInstancesRef.current.db) {
      chartInstancesRef.current.db = new Chart(dbChartRef.current, {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: 'Response Time (ms)',
            data: [],
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            fill: true,
            tension: 0.4,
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

    if (chartDataRef.current.labels.length > MAX_DATA_POINTS) {
      chartDataRef.current.labels.shift();
      chartDataRef.current.cpu.shift();
      chartDataRef.current.memory.shift();
      chartDataRef.current.error.shift();
      chartDataRef.current.db.shift();
    }

    if (chartInstancesRef.current.cpuMemory) {
      chartInstancesRef.current.cpuMemory.data.labels = chartDataRef.current.labels;
      chartInstancesRef.current.cpuMemory.data.datasets[0].data = chartDataRef.current.cpu;
      chartInstancesRef.current.cpuMemory.data.datasets[1].data = chartDataRef.current.memory;
      chartInstancesRef.current.cpuMemory.update('none');
    }

    if (chartInstancesRef.current.error) {
      chartInstancesRef.current.error.data.labels = chartDataRef.current.labels;
      chartInstancesRef.current.error.data.datasets[0].data = chartDataRef.current.error;
      chartInstancesRef.current.error.update('none');
    }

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
          setUploadStatus('');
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
    };
  }, [initCharts, updateCharts]);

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

  const uploadLogFile = async (file) => {
    if (!file) return;
    setIsAnalysing(true);
    setUploadStatus(`Uploading ${file.name}...`);
    
    const formData = new FormData();
    formData.append('file', file);
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/upload-logs`, {
        method: 'POST',
        body: formData
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Upload failed');
      }
      
      setUploadStatus(`Analyzing ${file.name}...`);
    } catch (error) {
      console.error('Failed to upload log file:', error);
      setUploadStatus(`Error: ${error.message}`);
      setIsAnalysing(false);
    }
  };

  const uploadGraphFile = async (file) => {
    if (!file) return;
    setIsAnalysing(true);
    setUploadStatus(`Uploading ${file.name}...`);
    
    const formData = new FormData();
    formData.append('file', file);
    formData.append('description', graphDescription);
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/upload-graph`, {
        method: 'POST',
        body: formData
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Upload failed');
      }
      
      setUploadStatus(`Analyzing graph...`);
      setGraphDescription('');
    } catch (error) {
      console.error('Failed to upload graph:', error);
      setUploadStatus(`Error: ${error.message}`);
      setIsAnalysing(false);
    }
  };

  // Helper functions
  const getMetricStatus = (metric, value) => {
    if (value === '--') return '';
    const thresh = thresholds[metric];
    if (!thresh) return 'status-green';
    
    if (metric === 'requestsPerSecond') {
      if (value <= thresh.critical) return 'status-red';
      if (value <= thresh.warn) return 'status-yellow';
      return 'status-green';
    }
    
    if (value >= thresh.critical) return 'status-red';
    if (value >= thresh.warn) return 'status-yellow';
    return 'status-green';
  };

  const getSeverityClass = (severity) => {
    if (severity === 'healthy') return 'severity-healthy';
    const classes = {
      critical: 'severity-critical',
      high: 'severity-high',
      medium: 'severity-medium',
      low: 'severity-low'
    };
    return classes[severity] || 'severity-unknown';
  };

  const getSeverityIcon = (severity) => {
    if (severity === 'healthy') return 'fa-check-circle';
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
        <div className="app-branding">
          <div className="logo-section">
            <i className="fas fa-chart-area"></i>
            <span className="app-name">Production Analyser</span>
          </div>
          <span className="app-subtitle">Prometheus + Grafana + AI</span>
        </div>
        <div className="nav-tabs">
          <button 
            className={`nav-tab ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
            data-testid="tab-dashboard"
          >
            <i className="fas fa-tachometer-alt"></i>
            Dashboard
          </button>
          <button 
            className={`nav-tab ${activeTab === 'upload' ? 'active' : ''}`}
            onClick={() => setActiveTab('upload')}
            data-testid="tab-upload"
          >
            <i className="fas fa-upload"></i>
            Upload & Analyze
          </button>
        </div>
        <div className="status-section">
          <div className="connection-status">
            <span className={`status-dot ${connected ? 'connected' : ''}`}></span>
            <span>{connected ? 'Live' : 'Offline'}</span>
          </div>
          <div className={`scenario-badge ${currentScenario !== 'none' ? 'active' : ''}`}>
            {currentScenario === 'none' ? 'Healthy' : scenarioLabels[currentScenario]}
          </div>
        </div>
      </header>

      {activeTab === 'dashboard' ? (
        <>
          {/* Main Content */}
          <main className="main-container">
            {/* Left Column */}
            <div className="left-column">
              {/* Metrics Panel */}
              <div className="panel metrics-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <i className="fas fa-microchip"></i>
                    Real-time Metrics
                  </div>
                  <span className="panel-badge">Live</span>
                </div>
                <div className="panel-content">
                  <div className="metrics-grid">
                    <div className={`metric-card ${getMetricStatus('cpuUsage', metrics.cpuUsage)}`} data-testid="metric-cpu">
                      <div className="metric-icon"><i className="fas fa-microchip"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">CPU</div>
                        <div className="metric-value">{metrics.cpuUsage}<span className="metric-unit">%</span></div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('memoryUsage', metrics.memoryUsage)}`} data-testid="metric-memory">
                      <div className="metric-icon"><i className="fas fa-memory"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">Memory</div>
                        <div className="metric-value">{metrics.memoryUsage}<span className="metric-unit">%</span></div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('requestsPerSecond', metrics.requestsPerSecond)}`} data-testid="metric-rps">
                      <div className="metric-icon"><i className="fas fa-exchange-alt"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">Requests/s</div>
                        <div className="metric-value">{metrics.requestsPerSecond}</div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('errorRate', metrics.errorRate)}`} data-testid="metric-error">
                      <div className="metric-icon"><i className="fas fa-bug"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">Error Rate</div>
                        <div className="metric-value">{metrics.errorRate}<span className="metric-unit">%</span></div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('diskUsage', metrics.diskUsage)}`} data-testid="metric-disk">
                      <div className="metric-icon"><i className="fas fa-hdd"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">Disk</div>
                        <div className="metric-value">{metrics.diskUsage}<span className="metric-unit">%</span></div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('dbResponseTime', metrics.dbResponseTime)}`} data-testid="metric-db">
                      <div className="metric-icon"><i className="fas fa-database"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">DB Response</div>
                        <div className="metric-value">{metrics.dbResponseTime}<span className="metric-unit">ms</span></div>
                      </div>
                    </div>
                    <div className={`metric-card ${getMetricStatus('activeConnections', metrics.activeConnections)}`} data-testid="metric-connections">
                      <div className="metric-icon"><i className="fas fa-network-wired"></i></div>
                      <div className="metric-info">
                        <div className="metric-label">Connections</div>
                        <div className="metric-value">{metrics.activeConnections}</div>
                      </div>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="charts-grid">
                    <div className="chart-container">
                      <div className="chart-header">
                        <span className="chart-title">CPU & Memory Usage</span>
                        <span className="chart-time">Last 2 min</span>
                      </div>
                      <div className="chart-wrapper">
                        <canvas ref={cpuMemoryChartRef}></canvas>
                      </div>
                    </div>
                    <div className="chart-container">
                      <div className="chart-header">
                        <span className="chart-title">Error Rate</span>
                        <span className="chart-time">Last 2 min</span>
                      </div>
                      <div className="chart-wrapper">
                        <canvas ref={errorChartRef}></canvas>
                      </div>
                    </div>
                    <div className="chart-container">
                      <div className="chart-header">
                        <span className="chart-title">DB Response Time</span>
                        <span className="chart-time">Last 2 min</span>
                      </div>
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
                    <i className="fas fa-stream"></i>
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
                    <i className="fas fa-robot"></i>
                    AI Analysis
                  </div>
                  {analysisTime && <span className="analysis-time">{analysisTime}</span>}
                </div>
                <div className="ai-content" data-testid="ai-analysis">
                  {!analysis ? (
                    <div className="analysis-waiting">
                      <div className="pulse-ring"></div>
                      <i className="fas fa-radar"></i>
                      <p>Monitoring system health...</p>
                      <p className="waiting-subtitle">Auto-analysis triggers on threshold breach</p>
                    </div>
                  ) : (
                    <div className="analysis-result">
                      <div className={`status-banner ${analysis.hasError === false && analysis.severity === 'healthy' ? 'healthy' : 'error'}`}>
                        <span className={`severity-badge ${getSeverityClass(analysis.severity)}`}>
                          <i className={`fas ${getSeverityIcon(analysis.severity)}`}></i>
                          {analysis.severity === 'healthy' ? 'System Healthy' : analysis.severity?.toUpperCase()}
                        </span>
                        {analysis.source && (
                          <span className="source-tag">
                            <i className="fas fa-file-alt"></i>
                            {analysis.source === 'uploaded_file' ? 'Uploaded Logs' : 'Uploaded Graph'}
                          </span>
                        )}
                      </div>

                      <div className="analysis-section">
                        <div className="section-label">
                          <i className="fas fa-file-medical-alt"></i>
                          Description
                        </div>
                        <div className="section-content description-box">
                          {analysis.description || 'No description available'}
                        </div>
                      </div>

                      {analysis.hasError !== false && (
                        <>
                          {analysis.rootCause && (
                            <div className="analysis-section">
                              <div className="section-label">
                                <i className="fas fa-search"></i>
                                Root Cause
                              </div>
                              <div className="section-content">{analysis.rootCause}</div>
                            </div>
                          )}

                          {analysis.recommendation && analysis.recommendation.length > 0 && (
                            <div className="analysis-section">
                              <div className="section-label">
                                <i className="fas fa-clipboard-list"></i>
                                Recommendations
                              </div>
                              <div className="section-content">
                                <ol className="recommendation-list">
                                  {analysis.recommendation.map((rec, i) => (
                                    <li key={i}>{rec}</li>
                                  ))}
                                </ol>
                              </div>
                            </div>
                          )}

                          {analysis.affectedComponents && analysis.affectedComponents.length > 0 && (
                            <div className="analysis-section">
                              <div className="section-label">
                                <i className="fas fa-cubes"></i>
                                Affected Components
                              </div>
                              <div className="section-content">
                                <div className="affected-tags">
                                  {analysis.affectedComponents.map((c, i) => (
                                    <span key={i} className="affected-tag">{c}</span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}

                          {analysis.estimatedImpact && (
                            <div className="analysis-section">
                              <div className="section-label">
                                <i className="fas fa-exclamation-triangle"></i>
                                Impact Assessment
                              </div>
                              <div className="section-content impact-box">{analysis.estimatedImpact}</div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </main>

          {/* Bottom Controls */}
          <footer className="bottom-bar">
            <div className="controls-container">
              <div className="control-group">
                <span className="control-label">Inject Failure:</span>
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
                    Deployment Issue
                  </button>
                </div>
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
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-brain"></i>
                      Analyze Now
                    </>
                  )}
                </button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        /* Upload Tab */
        <main className="upload-container">
          <div className="upload-grid">
            {/* Upload Log Files */}
            <div className="upload-card">
              <div className="upload-icon">
                <i className="fas fa-file-alt"></i>
              </div>
              <h3>Upload Log Files</h3>
              <p>Upload PDF or text log files for AI analysis</p>
              <input
                type="file"
                ref={logFileInputRef}
                accept=".pdf,.txt,.log"
                onChange={(e) => uploadLogFile(e.target.files[0])}
                style={{ display: 'none' }}
              />
              <button 
                className="upload-btn"
                onClick={() => logFileInputRef.current?.click()}
                disabled={isAnalysing}
                data-testid="upload-logs-btn"
              >
                <i className="fas fa-cloud-upload-alt"></i>
                Select Log File
              </button>
              <div className="supported-formats">
                Supports: PDF, TXT, LOG
              </div>
            </div>

            {/* Upload Graph Images */}
            <div className="upload-card">
              <div className="upload-icon graph-icon">
                <i className="fas fa-chart-line"></i>
              </div>
              <h3>Upload Graph Images</h3>
              <p>Upload screenshots of Grafana/Prometheus graphs</p>
              <textarea
                className="graph-description"
                placeholder="Describe what the graph shows (e.g., 'CPU spiked to 95% at 2:30 PM, memory gradually increasing')"
                value={graphDescription}
                onChange={(e) => setGraphDescription(e.target.value)}
                data-testid="graph-description"
              />
              <input
                type="file"
                ref={graphFileInputRef}
                accept="image/*"
                onChange={(e) => uploadGraphFile(e.target.files[0])}
                style={{ display: 'none' }}
              />
              <button 
                className="upload-btn graph-btn"
                onClick={() => graphFileInputRef.current?.click()}
                disabled={isAnalysing}
                data-testid="upload-graph-btn"
              >
                <i className="fas fa-image"></i>
                Select Graph Image
              </button>
              <div className="supported-formats">
                Supports: PNG, JPG, GIF, WebP
              </div>
            </div>
          </div>

          {/* Upload Status */}
          {uploadStatus && (
            <div className="upload-status" data-testid="upload-status">
              {isAnalysing && <span className="spinner"></span>}
              {uploadStatus}
            </div>
          )}

          {/* Analysis Results */}
          {analysis && (
            <div className="upload-analysis-panel">
              <div className="panel-header">
                <div className="panel-title">
                  <i className="fas fa-robot"></i>
                  Analysis Results
                </div>
                {analysis.filename && <span className="filename-tag">{analysis.filename}</span>}
              </div>
              <div className="ai-content">
                <div className="analysis-result">
                  <div className={`status-banner ${analysis.hasError === false && analysis.severity === 'healthy' ? 'healthy' : 'error'}`}>
                    <span className={`severity-badge ${getSeverityClass(analysis.severity)}`}>
                      <i className={`fas ${getSeverityIcon(analysis.severity)}`}></i>
                      {analysis.severity === 'healthy' ? 'No Errors Detected' : analysis.severity?.toUpperCase()}
                    </span>
                  </div>

                  <div className="analysis-section">
                    <div className="section-label">
                      <i className="fas fa-file-medical-alt"></i>
                      Description
                    </div>
                    <div className="section-content description-box">
                      {analysis.description || 'No description available'}
                    </div>
                  </div>

                  {analysis.hasError !== false && analysis.recommendation && analysis.recommendation.length > 0 && (
                    <div className="analysis-section">
                      <div className="section-label">
                        <i className="fas fa-clipboard-list"></i>
                        Recommendations
                      </div>
                      <div className="section-content">
                        <ol className="recommendation-list">
                          {analysis.recommendation.map((rec, i) => (
                            <li key={i}>{rec}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}

export default App;
