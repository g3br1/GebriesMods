// Просте файлове сховище: кожна "колекція" — це JSON-масив у server/data/<name>.json.
// Усі записи йдуть через одну чергу, щоб паралельні запити не перезаписували файл одночасно.
import fs from "fs/promises";
import path from "path";
import { DATA_DIR } from "./paths.js";

const fileOf = (name) => path.join(DATA_DIR, `${name}.json`);

async function ensureFile(filePath) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(filePath, "[]", "utf8");
  }
}

export async function readCollection(name) {
  const filePath = fileOf(name);
  await ensureFile(filePath);
  const raw = (await fs.readFile(filePath, "utf8")).trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    console.error(`[store] Файл ${name}.json пошкоджено — повертаю порожній список`);
    return [];
  }
}

async function writeCollection(name, list) {
  const filePath = fileOf(name);
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(list, null, 2), "utf8");
  await fs.rename(tmp, filePath); // атомарна заміна: файл ніколи не буде "напівзаписаним"
}

let queue = Promise.resolve();

/**
 * Змінює колекцію в черзі.
 * mutator(list) може змінювати список на місці та повертати будь-який результат.
 * Якщо mutator повертає { skipWrite: true, ... }, файл не перезаписується.
 */
export function updateCollection(name, mutator) {
  const task = async () => {
    const list = await readCollection(name);
    const result = await mutator(list);
    if (!(result && result.skipWrite)) {
      await writeCollection(name, list);
    }
    return result;
  };
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

export function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}
