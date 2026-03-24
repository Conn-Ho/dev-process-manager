// Electron 主进程示例
// 这个文件运行在 Node.js 环境，有完整的系统权限

const { app, BrowserWindow, ipcMain } = require('electron');
const { exec } = require('child_process');
const { promisify } = require('util');
const path = require('path');

const execAsync = promisify(exec);

let mainWindow;

// 创建窗口
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      // 关键：启用 Node.js 集成
      nodeIntegration: false,  // 推荐：关闭直接集成
      contextIsolation: true,   // 推荐：启用隔离
      preload: path.join(__dirname, 'preload.js')  // 使用预加载脚本
    },
    titleBarStyle: 'hiddenInset',  // macOS 原生样式
    backgroundColor: '#667eea'
  });

  // 加载前端
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile('dist/index.html');
  }
}

// 应用启动
app.whenReady().then(() => {
  createWindow();

  // macOS：点击 Dock 图标重新打开窗口
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 所有窗口关闭时退出
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ========================================
// IPC 通信：前端 ↔ 主进程
// ========================================

// 前端请求：获取进程列表
ipcMain.handle('get-processes', async () => {
  try {
    // 在主进程执行系统命令 ✓
    const { stdout } = await execAsync(
      `ps -eo pid,ppid,etime,rss,args | grep -E "node|npm|pnpm|vite|next" | grep -v grep`
    );

    const processes = parseProcesses(stdout);
    return { success: true, data: processes };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 前端请求：获取端口映射
ipcMain.handle('get-ports', async () => {
  try {
    const { stdout } = await execAsync('lsof -iTCP -sTCP:LISTEN -P -n');
    const ports = parsePorts(stdout);
    return { success: true, data: ports };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 前端请求：杀死进程
ipcMain.handle('kill-process', async (event, pid) => {
  try {
    await execAsync(`kill ${pid}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 前端请求：批量杀死进程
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

// 系统信息
ipcMain.handle('get-system-info', async () => {
  const os = require('os');
  return {
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    cpus: os.cpus().length,
    totalMemory: Math.round(os.totalmem() / 1024 / 1024 / 1024), // GB
    freeMemory: Math.round(os.freemem() / 1024 / 1024 / 1024),
  };
});

// ========================================
// 辅助函数
// ========================================

function parseProcesses(stdout) {
  // 解析进程信息（同 backend/server.js）
  // ...省略，和之前的实现一样
  return [];
}

function parsePorts(stdout) {
  // 解析端口信息
  // ...省略
  return [];
}

// ========================================
// macOS 特有功能
// ========================================

// 菜单栏图标（可选）
const { Menu, Tray } = require('electron');
let tray;

app.whenReady().then(() => {
  tray = new Tray('/path/to/icon.png');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show DevProc Manager', click: () => mainWindow.show() },
    { label: 'Quit', click: () => app.quit() }
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip('DevProc Manager');
});

// 通知（可选）
const { Notification } = require('electron');

function showNotification(title, body) {
  new Notification({
    title,
    body,
    icon: '/path/to/icon.png'
  }).show();
}

// 检测到新进程时通知
ipcMain.on('new-process-detected', (event, processName) => {
  showNotification(
    'New Process Detected',
    `${processName} has started`
  );
});
