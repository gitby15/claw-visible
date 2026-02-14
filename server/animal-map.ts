import fs from "fs";
import path from "path";

const ANIMAL_POOL = [
  "🐱", "🐶", "🐰", "🐻", "🦊", "🐼", "🐨", "🦁", "🐯", "🐮",
  "🐷", "🐸", "🐵", "🦉", "🐧", "🦋", "🐢", "🦈", "🐬", "🦜",
];

const CACHE_DIR = path.join(process.cwd(), ".cache");
const CACHE_PATH = path.join(CACHE_DIR, "animal-map.json");

/** 加载缓存的 agent -> emoji 映射 */
function loadMap(): Record<string, string> {
  try {
    if (fs.existsSync(CACHE_PATH)) {
      return JSON.parse(fs.readFileSync(CACHE_PATH, "utf-8"));
    }
  } catch {
    // 缓存损坏，忽略
  }
  return {};
}

/** 持久化映射到 .cache/animal-map.json */
function saveMap(map: Record<string, string>) {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  fs.writeFileSync(CACHE_PATH, JSON.stringify(map, null, 2), "utf-8");
}

// 内存缓存
let animalMap: Record<string, string> | null = null;

/** 获取 agent 对应的动物 emoji（稳定映射，持久化到 .cache/） */
export function getAnimalEmoji(agentName: string): string {
  if (!animalMap) {
    animalMap = loadMap();
  }

  if (animalMap[agentName]) {
    return animalMap[agentName];
  }

  // 找出已使用的 emoji
  const used = new Set(Object.values(animalMap));

  // 优先选未使用的，全部用完则用 hash 取模
  let emoji = ANIMAL_POOL.find((e) => !used.has(e));
  if (!emoji) {
    let hash = 0;
    for (let i = 0; i < agentName.length; i++) {
      hash = (hash * 31 + agentName.charCodeAt(i)) | 0;
    }
    emoji = ANIMAL_POOL[Math.abs(hash) % ANIMAL_POOL.length];
  }
  const result: string = emoji!;

  animalMap[agentName] = result;
  saveMap(animalMap);
  return result;
}
