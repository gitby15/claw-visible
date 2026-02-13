import fs from "fs";
import path from "path";

interface Agent {
  name: string;
  path: string;
  exists: boolean;
}

/**
 * 获取agents目录路径
 */
function getAgentsDir(): string {
  const homeDir = process.env.HOME || process.env.USERPROFILE || "";
  return path.join(homeDir, ".openclaw", "agents");
}

/**
 * 从目录项创建Agent对象
 */
function createAgentFromDir(agentsDir: string, folder: fs.Dirent): Agent {
  const agentPath = path.join(agentsDir, folder.name);
  return {
    name: folder.name,
    path: agentPath,
    exists: true,
  };
}

// 扫描~/.openclaw/agents 文件夹，里面的每个子文件夹都是一个agent
function scanAgent(): Agent[] {
  const agents: Agent[] = [];
  const agentsDir = getAgentsDir();

  if (!fs.existsSync(agentsDir)) {
    console.log(`Agents directory not found: ${agentsDir}`);
    return agents;
  }

  const items = fs.readdirSync(agentsDir, { withFileTypes: true });
  const agentFolders = items.filter((item) => item.isDirectory());

  agentFolders.forEach((folder) => {
    agents.push(createAgentFromDir(agentsDir, folder));
  });

  return agents;
}

// 给定一个agent的目录路径，监听路径中的两个文件变化：xxx/agent/auth-profiles.json和 xxx/sessions/sessions.json

type FileChangeEvent = {
  agentName: string;
  file: "auth-profiles" | "sessions";
  filePath: string;
};

type FileChangeCallback = (event: FileChangeEvent) => void;

function listenAgent(agent: Agent, onChange: FileChangeCallback): () => void {
  const watchTargets = [
    {
      filePath: path.join(agent.path, "agent", "auth-profiles.json"),
      file: "auth-profiles" as const,
    },
    {
      filePath: path.join(agent.path, "sessions", "sessions.json"),
      file: "sessions" as const,
    },
  ];

  const watchers: fs.FSWatcher[] = [];

  for (const target of watchTargets) {
    const dir = path.dirname(target.filePath);

    // 确保目录存在，否则无法监听
    if (!fs.existsSync(dir)) {
      console.log(`[listenAgent] Directory not found, skipping: ${dir}`);
      continue;
    }

    // 使用 fs.watch 监听目录，以便捕获文件创建和修改
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (filename !== path.basename(target.filePath)) {
        return;
      }
      onChange({
        agentName: agent.name,
        file: target.file,
        filePath: target.filePath,
      });
    });

    watchers.push(watcher);
    console.log(`[listenAgent] Watching: ${target.filePath}`);
  }

  // 返回一个清理函数，用于停止监听
  return () => {
    watchers.forEach((w) => w.close());
    console.log(`[listenAgent] Stopped watching agent: ${agent.name}`);
  };
}

export { scanAgent, listenAgent };
export type { Agent, FileChangeEvent, FileChangeCallback };
