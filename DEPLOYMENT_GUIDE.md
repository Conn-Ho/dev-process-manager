# 部署方案设计

## 当前架构限制

**问题**：如果部署到服务器，用户只能看到服务器上的进程，无法看到本地电脑的进程。

**原因**：`ps` 和 `lsof` 命令只能读取执行它们的机器上的进程信息。

---

## 解决方案对比

### 方案 1：本地运行模式（当前实现）✅

**架构**：
```
用户电脑
├── Backend (localhost:4000) - 读取本地进程
└── Frontend (localhost:5173) - 展示数据
```

**优点**：
- ✅ 简单直接，无需额外配置
- ✅ 数据完全本地，隐私安全
- ✅ 无需网络连接
- ✅ 零延迟

**缺点**：
- ❌ 每次使用需要启动服务器
- ❌ 不能远程访问
- ❌ 需要安装 Node.js

**适用场景**：
- 个人开发者日常使用
- 本地开发环境管理

---

### 方案 2：Electron 桌面应用 🖥️

**架构**：
```
打包成独立应用
├── Electron 主进程 (执行 ps/lsof)
├── 渲染进程 (React UI)
└── 单个可执行文件 (.app / .exe)
```

**优点**：
- ✅ 无需启动服务器
- ✅ 双击即用
- ✅ 可以设置开机自启
- ✅ 更好的系统集成（托盘图标、通知等）

**缺点**：
- ❌ 包体积较大（~100MB）
- ❌ 需要打包构建

**实现步骤**：
```bash
# 1. 安装 Electron
npm install electron electron-builder --save-dev

# 2. 创建主进程
// main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');

// 3. 打包
npm run build:electron
```

**适用场景**：
- 需要频繁使用的开发者
- 管理多台本地服务器

---

### 方案 3：Agent + 云端架构 🌐

**架构**：
```
┌──────────────────┐
│  用户电脑 A       │
│  Local Agent     │────┐
│  (收集进程)       │    │
└──────────────────┘    │
                        ▼
┌──────────────────┐   ┌─────────────┐
│  用户电脑 B       │   │  云端服务器  │
│  Local Agent     │──▶│  Web UI     │
│  (收集进程)       │   │  (展示)      │
└──────────────────┘   └─────────────┘
                        ▲
┌──────────────────┐    │
│  用户电脑 C       │    │
│  Local Agent     │────┘
│  (收集进程)       │
└──────────────────┘
```

**组件**：
1. **Local Agent**（轻量级，在用户电脑运行）
   - 收集本地进程信息
   - 通过 WebSocket 发送到云端
   - 接收云端的 kill 命令

2. **Cloud Server**（部署在服务器）
   - 接收所有 Agent 数据
   - 提供 Web UI
   - 转发控制命令

**优点**：
- ✅ 可以从任何地方访问
- ✅ 统一管理多台机器
- ✅ 团队协作（多人查看）
- ✅ 持久化历史记录

**缺点**：
- ❌ 需要保持 Agent 运行
- ❌ 需要网络连接
- ❌ 数据传输到云端（隐私问题）

**实现方案**：

#### A. 简化版（仅支持单用户）

```javascript
// local-agent.js（用户电脑运行）
const WebSocket = require('ws');
const { exec } = require('child_process');

const ws = new WebSocket('ws://your-server.com:4000');
const machineId = 'user-laptop-001';

// 每3秒发送进程数据
setInterval(async () => {
  const processes = await getProcesses();
  ws.send(JSON.stringify({
    type: 'update',
    machineId,
    data: processes
  }));
}, 3000);

// 接收 kill 命令
ws.on('message', (msg) => {
  const { type, pid } = JSON.parse(msg);
  if (type === 'kill') {
    exec(`kill ${pid}`);
  }
});
```

```javascript
// cloud-server.js（服务器运行）
const express = require('express');
const WebSocket = require('ws');

const app = express();
const wss = new WebSocket.Server({ port: 4000 });

const machines = new Map(); // machineId -> processes

wss.on('connection', (ws) => {
  ws.on('message', (msg) => {
    const { type, machineId, data } = JSON.parse(msg);
    if (type === 'update') {
      machines.set(machineId, data);
    }
  });
});

// API：获取所有机器的进程
app.get('/api/machines', (req, res) => {
  res.json(Array.from(machines.entries()));
});
```

#### B. 完整版（多用户 + 认证）

**技术栈**：
- Agent: Node.js + WebSocket Client
- Server: Express + Socket.io + Redis
- Frontend: React + Socket.io Client
- Auth: JWT Token

**数据流**：
```
1. 用户登录 → 获取 JWT Token
2. Agent 启动 → 使用 Token 连接 WebSocket
3. Agent 发送进程数据 → Server 存储到 Redis
4. Web UI 请求 → Server 返回用户的所有机器数据
5. Web UI 发送 kill 命令 → Server → Agent 执行
```

---

### 方案 4：VSCode 插件 🎨

**架构**：
```
VSCode Extension
├── Extension Host (Node.js) - 执行 ps/lsof
└── Webview (React) - 显示 UI
```

**优点**：
- ✅ 集成在开发环境中
- ✅ 无需单独启动
- ✅ 可以和代码上下文结合

**缺点**：
- ❌ 只能在 VSCode 中使用
- ❌ 开发复杂度较高

**实现示例**：
```typescript
// extension.ts
import * as vscode from 'vscode';
import { exec } from 'child_process';

export function activate(context: vscode.ExtensionContext) {
  const provider = new ProcessViewProvider();
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      'devprocManager.view',
      provider
    )
  );
}

class ProcessViewProvider implements vscode.WebviewViewProvider {
  resolveWebviewView(webviewView: vscode.WebviewView) {
    // 设置 Webview 内容（React UI）
    webviewView.webview.html = getWebviewContent();

    // 处理消息
    webviewView.webview.onDidReceiveMessage(async (message) => {
      if (message.command === 'getProcesses') {
        const processes = await getProcesses();
        webviewView.webview.postMessage({
          command: 'updateProcesses',
          data: processes
        });
      }
    });
  }
}
```

---

### 方案 5：Chrome 插件（仅限 Web 进程）

**限制**：Chrome 插件只能访问浏览器标签页，无法访问系统进程。

**只能监控**：
- 浏览器标签页
- Service Workers
- Extensions

**不适用于**：监控 Node.js/Vite/Next.js 等开发服务器

---

## 推荐方案

### 个人开发者
→ **方案 1（本地运行）** 或 **方案 2（Electron）**

### 团队/公司
→ **方案 3（Agent + 云端）** + 添加用户认证

### VSCode 重度用户
→ **方案 4（VSCode 插件）**

---

## 快速改造：Electron 版本

如果你想快速改造成桌面应用，可以这样做：

### 1. 安装依赖
```bash
npm install electron electron-builder --save-dev
```

### 2. 创建 main.js
```javascript
const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow;
let backendProcess;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  // 生产环境：加载打包后的文件
  mainWindow.loadFile('dist/index.html');

  // 开发环境：加载 Vite 服务器
  // mainWindow.loadURL('http://localhost:5173');
}

// 启动后端
function startBackend() {
  backendProcess = spawn('node', ['backend/server.js']);
  backendProcess.stdout.on('data', (data) => {
    console.log(`Backend: ${data}`);
  });
}

app.whenReady().then(() => {
  startBackend();
  setTimeout(createWindow, 2000); // 等待后端启动
});

app.on('window-all-closed', () => {
  if (backendProcess) backendProcess.kill();
  app.quit();
});
```

### 3. 修改 package.json
```json
{
  "main": "main.js",
  "scripts": {
    "electron": "electron .",
    "build:electron": "electron-builder"
  },
  "build": {
    "appId": "com.devproc.manager",
    "productName": "DevProc Manager",
    "files": [
      "dist/**/*",
      "backend/**/*",
      "main.js"
    ],
    "mac": {
      "category": "public.app-category.developer-tools"
    }
  }
}
```

### 4. 打包
```bash
npm run build        # 构建前端
npm run build:electron  # 打包 Electron
```

生成文件：
- macOS: `dist/DevProc Manager.app`
- Windows: `dist/DevProc Manager.exe`
- Linux: `dist/devproc-manager.AppImage`

---

## 总结

| 方案 | 适用场景 | 开发难度 | 用户体验 |
|------|----------|----------|----------|
| 本地运行 | 个人使用 | ⭐ 简单 | ⭐⭐⭐ 需手动启动 |
| Electron | 频繁使用 | ⭐⭐ 中等 | ⭐⭐⭐⭐⭐ 双击即用 |
| Agent+云端 | 团队/多机器 | ⭐⭐⭐⭐ 复杂 | ⭐⭐⭐⭐ 远程访问 |
| VSCode插件 | VSCode用户 | ⭐⭐⭐ 中等 | ⭐⭐⭐⭐ 无缝集成 |

**我的建议**：
1. 先用方案 1（当前实现）验证功能
2. 如果喜欢，升级到方案 2（Electron）
3. 如果需要团队协作，再考虑方案 3（Agent）
