import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const app = express();
const PORT = 4000;

app.use(cors());
app.use(express.json());

// Get all development processes
app.get('/api/processes', async (req, res) => {
  try {
    const processes = await getDevProcesses();
    res.json(processes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get port mappings
app.get('/api/ports', async (req, res) => {
  try {
    const ports = await getPortMappings();
    res.json(ports);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Kill a process
app.post('/api/kill/:pid', async (req, res) => {
  try {
    const { pid } = req.params;
    await execAsync(`kill ${pid}`);
    res.json({ success: true, message: `Process ${pid} killed` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Kill all processes for a project
app.post('/api/kill-project', async (req, res) => {
  try {
    const { pids } = req.body;
    for (const pid of pids) {
      await execAsync(`kill ${pid}`).catch(() => {});
    }
    res.json({ success: true, message: `Killed ${pids.length} processes` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

async function getDevProcesses() {
  // Get all node-related processes
  const { stdout } = await execAsync(
    `ps -eo pid,ppid,etime,rss,args | grep -E "node|npm|pnpm|vite|next|tsx|nodemon|webpack|turbo" | grep -v grep`
  ).catch(() => ({ stdout: '' }));

  if (!stdout.trim()) return [];

  const lines = stdout.trim().split('\n');
  const processes = [];

  for (const line of lines) {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.+)$/);
    if (!match) continue;

    const [, pid, ppid, etime, rss, args] = match;

    // Filter out irrelevant processes (like Notion, Claude Code, etc.)
    if (args.includes('Notion') || args.includes('Claude Code') || args.includes('grep')) {
      continue;
    }

    // Only include development-related processes
    if (!isDevelopmentProcess(args)) continue;

    processes.push({
      pid: parseInt(pid),
      ppid: parseInt(ppid),
      runtime: etime,
      memory: Math.round(parseInt(rss) / 1024), // Convert to MB
      command: args,
      projectPath: extractProjectPath(args),
      framework: detectFramework(args),
      type: detectProcessType(args)
    });
  }

  // Group processes by project
  return groupProcessesByProject(processes);
}

async function getPortMappings() {
  const { stdout } = await execAsync(
    `lsof -iTCP -sTCP:LISTEN -P -n | grep -E "node|npm|pnpm"`
  ).catch(() => ({ stdout: '' }));

  if (!stdout.trim()) return [];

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

  return ports;
}

function isDevelopmentProcess(command) {
  const devKeywords = [
    'dev', 'start', 'vite', 'next', 'webpack',
    'nodemon', 'tsx watch', 'turbo', 'serve'
  ];
  return devKeywords.some(keyword => command.includes(keyword));
}

function extractProjectPath(command) {
  // Try to extract project path from command
  const pathMatch = command.match(/\/Users\/[^\s]+?\/(?:Workspace|projects|git)\/[^\s\/]+/);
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
      // days-hours:minutes
      return parseInt(parts[0]) * 86400 + parseInt(parts[1]) * 3600 + parseInt(parts[2]) * 60;
    } else if (parts.length === 2) {
      // hours:minutes or minutes:seconds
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
  // Consider a process zombie if running > 24 hours
  const runtimeSeconds = compareRuntime(proc.runtime, '0:00');
  return runtimeSeconds > 86400; // 24 hours
}

app.listen(PORT, () => {
  console.log(`🚀 DevProc Manager API running on http://localhost:${PORT}`);
});
