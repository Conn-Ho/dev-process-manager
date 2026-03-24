import { useState, useEffect } from 'react';
import './App.css';

const API_URL = 'http://localhost:4000';

// 检测是否在 Electron 环境
const isElectron = window.electronAPI?.isElectron || false;

function App() {
  const [projects, setProjects] = useState([]);
  const [ports, setPorts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [systemInfo, setSystemInfo] = useState(null);

  const fetchData = async () => {
    try {
      let processesData, portsData;

      if (isElectron) {
        // Electron 环境：使用 IPC 通信
        const [processesResult, portsResult] = await Promise.all([
          window.electronAPI.getProcesses(),
          window.electronAPI.getPorts()
        ]);

        processesData = processesResult.success ? processesResult.data : [];
        portsData = portsResult.success ? portsResult.data : [];
      } else {
        // Web 环境：使用 HTTP API
        const [processesRes, portsRes] = await Promise.all([
          fetch(`${API_URL}/api/processes`),
          fetch(`${API_URL}/api/ports`)
        ]);

        processesData = await processesRes.json();
        portsData = await portsRes.json();
      }

      // Map ports to processes
      const portMap = new Map(portsData.map(p => [p.pid, p.port]));

      const projectsWithPorts = processesData.map(project => ({
        ...project,
        ports: project.processes
          .map(p => portMap.get(p.pid))
          .filter(Boolean)
      }));

      setProjects(projectsWithPorts);
      setPorts(portsData);
      setLastUpdate(new Date());
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  // 获取系统信息（仅 Electron）
  useEffect(() => {
    if (isElectron) {
      window.electronAPI.getSystemInfo().then(setSystemInfo);
    }
  }, []);

  // 监听托盘刷新事件（仅 Electron）
  useEffect(() => {
    if (isElectron) {
      const cleanup = window.electronAPI.onRefresh(() => {
        fetchData();
      });
      return cleanup;
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 3000); // Refresh every 3s
    return () => clearInterval(interval);
  }, []);

  const killProcess = async (pid) => {
    if (!confirm(`Are you sure you want to kill process ${pid}?`)) return;

    try {
      if (isElectron) {
        // Electron 环境
        const result = await window.electronAPI.killProcess(pid);
        if (!result.success) {
          alert('Failed to kill process: ' + result.error);
          return;
        }
      } else {
        // Web 环境
        await fetch(`${API_URL}/api/kill/${pid}`, { method: 'POST' });
      }
      fetchData();
    } catch (error) {
      alert('Failed to kill process: ' + error.message);
    }
  };

  const killProject = async (pids, projectName) => {
    if (!confirm(`Kill all ${pids.length} processes for "${projectName}"?`)) return;

    try {
      if (isElectron) {
        // Electron 环境
        const result = await window.electronAPI.killProcesses(pids);
        if (!result.success) {
          alert('Failed to kill processes: ' + result.error);
          return;
        }
      } else {
        // Web 环境
        await fetch(`${API_URL}/api/kill-project`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pids })
        });
      }
      fetchData();
    } catch (error) {
      alert('Failed to kill project: ' + error.message);
    }
  };

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Loading processes...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <h1>🔧 DevProc Manager {isElectron && <span className="electron-badge">Desktop</span>}</h1>
          <div className="header-stats">
            <span className="stat">
              <strong>{projects.length}</strong> Projects
            </span>
            <span className="stat">
              <strong>{projects.reduce((sum, p) => sum + p.processCount, 0)}</strong> Processes
            </span>
            <span className="stat">
              <strong>{Math.round(projects.reduce((sum, p) => sum + p.totalMemory, 0))}</strong> MB
            </span>
            {isElectron && systemInfo && (
              <span className="stat">
                <strong>{systemInfo.freeMemory}/{systemInfo.totalMemory}</strong> GB Free
              </span>
            )}
            <span className="last-update">
              Updated: {lastUpdate.toLocaleTimeString()}
            </span>
          </div>
        </div>
      </header>

      <main className="main">
        {projects.length === 0 ? (
          <div className="empty-state">
            <h2>No development processes found</h2>
            <p>Start a development server to see it here</p>
          </div>
        ) : (
          <div className="projects-grid">
            {projects.map((project, idx) => (
              <ProjectCard
                key={idx}
                project={project}
                onKillProcess={killProcess}
                onKillProject={killProject}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function ProjectCard({ project, onKillProcess, onKillProject }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`project-card ${project.isZombie ? 'zombie' : ''}`}>
      <div className="card-header">
        <div className="project-info">
          <h3 className="project-name">{project.name}</h3>
          <p className="project-path">{project.path}</p>
          {project.isZombie && (
            <span className="zombie-badge">⚠️ Zombie Process</span>
          )}
        </div>
        <button
          className="kill-all-btn"
          onClick={() => onKillProject(
            project.processes.map(p => p.pid),
            project.name
          )}
        >
          🗑️ Kill All
        </button>
      </div>

      <div className="card-stats">
        <div className="stat-item">
          <span className="stat-label">Frameworks</span>
          <span className="stat-value">
            {project.frameworks.join(', ') || 'Unknown'}
          </span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Processes</span>
          <span className="stat-value">{project.processCount}</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Memory</span>
          <span className="stat-value">{project.totalMemory} MB</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Runtime</span>
          <span className="stat-value">{project.oldestRuntime}</span>
        </div>
      </div>

      {project.ports.length > 0 && (
        <div className="ports">
          <span className="ports-label">Ports:</span>
          {project.ports.map(port => (
            <a
              key={port}
              href={`http://localhost:${port}`}
              target="_blank"
              rel="noopener noreferrer"
              className="port-badge"
            >
              :{port}
            </a>
          ))}
        </div>
      )}

      <button
        className="toggle-btn"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? '▼' : '▶'} {expanded ? 'Hide' : 'Show'} Processes
      </button>

      {expanded && (
        <div className="processes-list">
          {project.processes.map(proc => (
            <ProcessItem
              key={proc.pid}
              process={proc}
              onKill={() => onKillProcess(proc.pid)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProcessItem({ process, onKill }) {
  return (
    <div className="process-item">
      <div className="process-info">
        <div className="process-header">
          <span className="process-pid">PID: {process.pid}</span>
          <span className={`process-type type-${process.type}`}>
            {process.type}
          </span>
          <span className="process-framework">{process.framework}</span>
        </div>
        <code className="process-command">{process.command}</code>
        <div className="process-stats">
          <span>Memory: {process.memory} MB</span>
          <span>Runtime: {process.runtime}</span>
        </div>
      </div>
      <button className="kill-btn" onClick={onKill}>
        ✕
      </button>
    </div>
  );
}

export default App;
