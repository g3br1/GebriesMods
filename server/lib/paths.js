import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const SERVER_DIR = path.resolve(here, "..");
export const PROJECT_ROOT = path.resolve(SERVER_DIR, "..");
export const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
export const DATA_DIR = path.join(SERVER_DIR, "data");
export const UPLOADS_DIR = path.join(SERVER_DIR, "uploads");
