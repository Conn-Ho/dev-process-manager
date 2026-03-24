# DevProc Manager - macOS Desktop App

A native macOS application to monitor and manage development processes running on your Mac.

## Features

- **Real-time Process Monitoring**: Automatically detects Node.js, npm, pnpm, Vite, Next.js, and other development servers
- **Project Grouping**: Intelligently groups processes by project directory
- **Port Mapping**: Shows which ports each project is using with clickable links
- **Memory Tracking**: Displays memory usage for each process and project
- **Process Control**: Kill individual processes or entire projects
- **Zombie Detection**: Identifies processes running for >24 hours
- **System Tray**: Runs in the background with easy access from the menu bar
- **Native macOS UI**: Follows macOS design guidelines with native title bar and menus

## Development

### Prerequisites
- macOS 10.13+
- Node.js 20.19+ or 22.12+
- npm or pnpm

### Running in Development Mode

\`\`\`bash
# Start both Vite dev server and Electron app
npm run dev:all

# Or run them separately:
npm run dev:vite  # Start Vite dev server (port 5173)
npm run dev       # Start Electron app
\`\`\`

The app will open automatically and start monitoring your development processes.

### Building for Production

\`\`\`bash
# Build the frontend first
npm run build

# Create a .dmg installer and .zip for distribution
npm run build:electron

# Output will be in the dist/ directory
\`\`\`

The build will create both:
- **DMG installer**: DevProc Manager-1.0.0-arm64.dmg (Apple Silicon)
- **DMG installer**: DevProc Manager-1.0.0-x64.dmg (Intel Macs)
- **ZIP archives**: For both architectures

## How It Works

### Process Detection
The app scans for development processes using macOS system commands:
- Searches for processes running Node.js, npm, pnpm, Vite, Next.js, Webpack, Turbo, etc.
- Extracts project paths from the command arguments
- Groups related processes by their parent project directory

### Framework Detection
Automatically identifies the framework being used:
- **Next.js**: Next.js development servers
- **Vite**: Vite-powered apps
- **Webpack**: Webpack dev servers
- **Turborepo**: Monorepo workspaces
- **Node.js**: tsx, nodemon, and other Node.js tools

### Process Types
Categorizes processes into types:
- **root**: Main package.json dev commands
- **monorepo**: Turborepo/Lerna processes
- **frontend**: Vite, Next.js, React
- **backend**: Node.js servers, APIs
- **build-tool**: esbuild, webpack
- **worker**: Background workers

## Architecture

\`\`\`
dev-process-manager/
├── main.js              # Electron main process (Node.js environment)
├── preload.js           # Security bridge (IPC communication)
├── frontend/            # React UI (runs in renderer process)
│   ├── src/
│   │   ├── App.jsx      # Main UI component
│   │   └── App.css      # Styles
│   └── dist/            # Built frontend (production)
├── package.json         # Electron build config
└── backend/             # Standalone HTTP server (optional)
    └── server.js        # Can still run as web app
\`\`\`

### Electron IPC Communication

The app uses secure IPC (Inter-Process Communication) between the main and renderer processes:

**Main Process** (main.js):
- Has full access to Node.js APIs and macOS system commands
- Handles process scanning, killing, and system information
- Creates the app window, tray icon, and native menus

**Preload Script** (preload.js):
- Security bridge using \`contextBridge\`
- Exposes only specific, safe APIs to the renderer

**Renderer Process** (React UI):
- Runs the React app in a sandboxed browser environment
- Communicates with main process via IPC only
- Cannot directly access Node.js or system APIs

### Dual-Mode Support

The React frontend can run in two modes:
1. **Electron Mode**: Uses IPC to communicate with main process
2. **Web Mode**: Falls back to HTTP API (backend/server.js)

Detection is automatic:
\`\`\`javascript
const isElectron = window.electronAPI?.isElectron || false;
\`\`\`

## macOS-Specific Features

- **Native Title Bar**: Uses \`hiddenInset\` style for macOS Big Sur+
- **System Tray**: Persistent tray icon with menu
- **Native Menus**: Standard macOS menu bar items
- **Dark Mode Support**: Automatically adapts to system theme
- **App Signing**: Ready for code signing and notarization
- **Universal Binary**: Builds for both Apple Silicon (arm64) and Intel (x64)

## Permissions

The app requires access to:
- **Process List**: To scan running development processes
- **Process Control**: To kill processes (requires user confirmation)

No additional macOS permissions are needed.

## Troubleshooting

### Port already in use
If you see "Port 5173 is in use", kill the existing process:
\`\`\`bash
lsof -ti:5173 | xargs kill
\`\`\`

### Canvas dependency error
The app no longer uses the canvas library (removed to avoid native dependency issues).

### Electron won't start
Make sure all dependencies are installed:
\`\`\`bash
npm install
cd frontend && npm install
\`\`\`

## Web Version (Optional)

You can still run the standalone web version:

\`\`\`bash
# Terminal 1: Start backend server
cd backend
npm install
npm start

# Terminal 2: Start frontend
cd frontend
npm install
npm run dev

# Open http://localhost:5173
\`\`\`

## License

MIT
