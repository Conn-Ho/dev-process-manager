const { contextBridge, ipcRenderer } = require('electron');

// 安全地暴露 API 给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // 标识是否在 Electron 环境
  isElectron: true,

  // 平台信息
  platform: process.platform,

  // 获取进程列表
  getProcesses: () => ipcRenderer.invoke('get-processes'),

  // 获取端口映射
  getPorts: () => ipcRenderer.invoke('get-ports'),

  // 杀死单个进程
  killProcess: (pid) => ipcRenderer.invoke('kill-process', pid),

  // 批量杀死进程
  killProcesses: (pids) => ipcRenderer.invoke('kill-processes', pids),

  // 获取系统信息
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),

  // 监听刷新事件（从托盘菜单触发）
  onRefresh: (callback) => {
    ipcRenderer.on('trigger-refresh', callback);
    return () => ipcRenderer.removeListener('trigger-refresh', callback);
  }
});
