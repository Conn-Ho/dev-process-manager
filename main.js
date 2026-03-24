const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage } = require('electron');
const { exec } = require('child_process');
const { promisify } = require('util');
const path = require('path');

const execAsync = promisify(exec);

let mainWindow;
let tray;

// 创建主窗口
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    titleBarStyle: 'hiddenInset', // macOS 原生样式
    backgroundColor: '#667eea',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    show: false // 等加载完再显示
  });

  // 开发环境加载 Vite 服务器
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    // 生产环境加载打包后的文件
    mainWindow.loadFile(path.join(__dirname, 'frontend/dist/index.html'));
  }

  // 窗口准备好后显示
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 窗口关闭时最小化到托盘而非退出
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
    return false;
  });
}

// 创建托盘图标
function createTray() {
  // 使用文本创建简单的托盘图标（macOS Template Image）
  const icon = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAAdgAAAHYBTnsmCAAAABl0RVh0U29mdHdhcmUAd3d3Lmlua3NjYXBlLm9yZ5vuPBoAAAFFSURBVDiNpdM9S8NAGMDx/5Nc0kKhUBAnRRBE0MVBEPwAfgAHt+Lk5OSig4uTDn4BwQ/g4KCIgkPBQRBBEKGDFDoUSimFNjG5Jpc4tDG1KPjAnrvnHn73vBxHRPxnWJYlpmkiIqiqiud5/xlsfd/H931M00RVVRRFQdd1TNMkCAL2G4gIQRCgaRq6riMiKIpCGIY0m030fZ9msxmFZVlRWJbFcDikVqtRLBbJ5XJks1mKxSL1ep1er0e73f4ZTKdTAJLJJLZt0+l0WCwWjEYj+v0+tm2TSCTQdR3LsuIBwzAQEVzXJZ/PMxwOGY/HzOdzZrMZ4/GY0WiEbdtomoaiKPGAqqpUKhWy2Sy1Wo3xeMx0OmU+n7PZbAjDEMdxSKfT5HK5eKBWq1EqlchkMti2zeP+B8MwSCQS8cBoNIpOPJ1Oouu7rkun04kH3gHrP12nXc8qAAAAAElFTkSuQmCC'
  );

  tray = new Tray(icon);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show DevProc Manager',
      click: () => {
        mainWindow.show();
      }
    },
    { type: 'separator' },
    {
      label: 'Refresh',
      click: () => {
        mainWindow.webContents.send('trigger-refresh');
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip('DevProc Manager');

  // 点击托盘图标显示窗口
  tray.on('click', () => {
    mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
  });
}

// 创建应用菜单
function createMenu() {
  const template = [
    {
      label: 'DevProc Manager',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// ========================================
// IPC 通信处理
// ========================================

// 获取进程列表
ipcMain.handle('get-processes', async () => {
  try {
    const { stdout } = await execAsync(
      `ps -eo pid,ppid,etime,rss,args | grep -E "node|npm|pnpm|vite|next|tsx|nodemon|webpack|turbo" | grep -v grep`
    ).catch(() => ({ stdout: '' }));

    if (!stdout.trim()) {
      return { success: true, data: [] };
    }

    const lines = stdout.trim().split('\n');
    const processes = [];

    for (const line of lines) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.+)$/);
      if (!match) continue;

      const [, pid, ppid, etime, rss, args] = match;

      // 过滤掉不相关的进程
      if (args.includes('Notion') || args.includes('grep') || args.includes('Electron')) {
        continue;
      }

      if (!isDevelopmentProcess(args)) continue;

      processes.push({
        pid: parseInt(pid),
        ppid: parseInt(ppid),
        runtime: etime,
        memory: Math.round(parseInt(rss) / 1024),
        command: args,
        projectPath: extractProjectPath(args),
        framework: detectFramework(args),
        type: detectProcessType(args)
      });
    }

    const grouped = groupProcessesByProject(processes);
    return { success: true, data: grouped };
  } catch (error) {
    console.error('Error getting processes:', error);
    return { success: false, error: error.message, data: [] };
  }
});

// 获取端口映射
ipcMain.handle('get-ports', async () => {
  try {
    const { stdout } = await execAsync(
      `lsof -iTCP -sTCP:LISTEN -P -n | grep -E "node|npm|pnpm"`
    ).catch(() => ({ stdout: '' }));

    if (!stdout.trim()) {
      return { success: true, data: [] };
    }

    const lines = stdout.trim().split('\n');
    const ports = [];

    for (const line of lines) {
      const parts = line.split(/\s+/);
      const pid = parseInt(parts[1]);
      const portMatch = line.match(/:(\d+)\s+\(LISTEN\)/);

      if (portMatch) {
        ports.push({
          port: parseInt(portMatch[1]),
          pid: pid
        });
      }
    }

    return { success: true, data: ports };
  } catch (error) {
    return { success: false, error: error.message, data: [] };
  }
});

// 杀死进程
ipcMain.handle('kill-process', async (event, pid) => {
  try {
    await execAsync(`kill ${pid}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 批量杀死进程
ipcMain.handle('kill-processes', async (event, pids) => {
  try {
    for (const pid of pids) {
      await execAsync(`kill ${pid}`).catch(() => {});
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 获取系统信息
ipcMain.handle('get-system-info', async () => {
  const os = require('os');
  return {
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model || 'Unknown',
    totalMemory: Math.round(os.totalmem() / 1024 / 1024 / 1024),
    freeMemory: Math.round(os.freemem() / 1024 / 1024 / 1024),
    uptime: Math.round(os.uptime() / 3600)
  };
});

// ========================================
// 辅助函数
// ========================================

function isDevelopmentProcess(command) {
  const devKeywords = [
    'dev', 'start', 'vite', 'next', 'webpack',
    'nodemon', 'tsx watch', 'turbo', 'serve'
  ];
  return devKeywords.some(keyword => command.includes(keyword));
}

function extractProjectPath(command) {
  const pathMatch = command.match(/\/Users\/[^\s]+?\/(?:Workspace|projects|git)\/[^\/\s]+/);
  if (pathMatch) {
    return pathMatch[0];
  }
  return null;
}

function detectFramework(command) {
  if (command.includes('next')) return 'Next.js';
  if (command.includes('vite')) return 'Vite';
  if (command.includes('webpack')) return 'Webpack';
  if (command.includes('turbo')) return 'Turborepo';
  if (command.includes('tsx') || command.includes('nodemon')) return 'Node.js';
  if (command.includes('react-scripts')) return 'Create React App';
  return 'Unknown';
}

function detectProcessType(command) {
  if (command.includes('pnpm dev') || command.includes('npm run dev')) return 'root';
  if (command.includes('turbo')) return 'monorepo';
  if (command.includes('next')) return 'frontend';
  if (command.includes('vite')) return 'frontend';
  if (command.includes('tsx') || command.includes('nodemon')) return 'backend';
  if (command.includes('esbuild')) return 'build-tool';
  return 'worker';
}

function groupProcessesByProject(processes) {
  const projects = new Map();

  for (const proc of processes) {
    const projectPath = proc.projectPath || 'unknown';
    const projectName = projectPath.split('/').pop() || 'Unknown Project';

    if (!projects.has(projectPath)) {
      projects.set(projectPath, {
        name: projectName,
        path: projectPath,
        processes: [],
        totalMemory: 0,
        frameworks: new Set(),
        ports: []
      });
    }

    const project = projects.get(projectPath);
    project.processes.push(proc);
    project.totalMemory += proc.memory;
    if (proc.framework) project.frameworks.add(proc.framework);
  }

  return Array.from(projects.values()).map(project => ({
    ...project,
    frameworks: Array.from(project.frameworks),
    processCount: project.processes.length,
    oldestRuntime: project.processes.reduce((max, p) =>
      compareRuntime(p.runtime, max) > 0 ? p.runtime : max, '0:00'
    ),
    isZombie: project.processes.some(p => isZombieProcess(p))
  }));
}

function compareRuntime(time1, time2) {
  const toSeconds = (time) => {
    const parts = time.split(/[-:]/);
    if (parts.length === 3) {
      return parseInt(parts[0]) * 86400 + parseInt(parts[1]) * 3600 + parseInt(parts[2]) * 60;
    } else if (parts.length === 2) {
      if (time.includes('-')) {
        return parseInt(parts[0]) * 86400 + parseInt(parts[1]) * 3600;
      }
      return parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60;
    }
    return 0;
  };
  return toSeconds(time1) - toSeconds(time2);
}

function isZombieProcess(proc) {
  const runtimeSeconds = compareRuntime(proc.runtime, '0:00');
  return runtimeSeconds > 86400;
}

// ========================================
// 应用生命周期
// ========================================

app.whenReady().then(() => {
  createWindow();
  createTray();
  createMenu();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow.show();
    }
  });
});

app.on('window-all-closed', () => {
  // macOS 下保持应用运行（托盘）
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
});

// 开发环境下的热重载
if (process.env.NODE_ENV === 'development') {
  try {
    require('electron-reload')(__dirname, {
      electron: path.join(__dirname, 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit'
    });
  } catch (e) {
    console.log('electron-reload not available, hot reload disabled');
  }
}
