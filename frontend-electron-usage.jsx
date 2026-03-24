// 前端代码示例：如何在 Electron 环境中使用

import { useState, useEffect } from 'react';

function App() {
  const [processes, setProcesses] = useState([]);
  const [isElectron, setIsElectron] = useState(false);

  useEffect(() => {
    // 检测是否在 Electron 环境
    setIsElectron(window.electronAPI?.isElectron || false);
  }, []);

  const fetchData = async () => {
    if (isElectron) {
      // ✅ Electron 环境：使用 IPC 通信
      const result = await window.electronAPI.getProcesses();
      if (result.success) {
        setProcesses(result.data);
      }
    } else {
      // ✅ Web 环境：使用 HTTP API
      const res = await fetch('http://localhost:4000/api/processes');
      const data = await res.json();
      setProcesses(data);
    }
  };

  const killProcess = async (pid) => {
    if (isElectron) {
      // ✅ Electron：直接调用系统命令
      const result = await window.electronAPI.killProcess(pid);
      if (result.success) {
        fetchData(); // 刷新列表
      }
    } else {
      // ✅ Web：通过 HTTP API
      await fetch(`http://localhost:4000/api/kill/${pid}`, {
        method: 'POST'
      });
      fetchData();
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 3000);
    return () => clearInterval(interval);
  }, [isElectron]);

  return (
    <div>
      <h1>DevProc Manager {isElectron && '(Desktop App)'}</h1>
      {/* UI 代码保持不变 */}
    </div>
  );
}

// ========================================
// 额外功能：只有 Electron 才有
// ========================================

function ElectronOnlyFeatures() {
  const [systemInfo, setSystemInfo] = useState(null);

  useEffect(() => {
    if (window.electronAPI?.isElectron) {
      window.electronAPI.getSystemInfo().then(setSystemInfo);
    }
  }, []);

  if (!window.electronAPI?.isElectron) {
    return null; // Web 环境不显示
  }

  return (
    <div className="system-info">
      <h3>System Information</h3>
      <p>Platform: {systemInfo?.platform}</p>
      <p>CPUs: {systemInfo?.cpus}</p>
      <p>Total Memory: {systemInfo?.totalMemory} GB</p>
      <p>Free Memory: {systemInfo?.freeMemory} GB</p>
    </div>
  );
}

// ========================================
// 自动检测新进程（Electron 独有）
// ========================================

let lastProcessCount = 0;

function useProcessNotification(processes) {
  useEffect(() => {
    if (!window.electronAPI?.isElectron) return;

    if (processes.length > lastProcessCount) {
      const newProcess = processes[processes.length - 1];
      window.electronAPI.notifyNewProcess(newProcess.name);
    }
    lastProcessCount = processes.length;
  }, [processes]);
}
