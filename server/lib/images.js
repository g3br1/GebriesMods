// Збереження зображень (обкладинки модів та ігор, скріншоти).
// Файли лежать у server/uploads/images і віддаються за адресою /media/<ім'я>.
import express from "express";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { UPLOADS_DIR } from "./paths.js";
import { HttpError } from "./http.js";

export const MAX_IMAGE_MB = 5;
export const IMAGES_DIR = path.join(UPLOADS_DIR, "images");

/** Middleware: тіло запиту — сирі байти зображення (application/octet-stream). */
export const imageBody = express.raw({ type: "application/octet-stream", limit: `${MAX_IMAGE_MB}mb` });

/** Тип зображення визначаємо за "магічними байтами", а не за розширенням імені файлу.
 *  SVG свідомо не приймаємо: він може містити скрипти. */
function detectImageExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return ".png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf.toString("ascii", 0, 4) === "GIF8") return ".gif";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return null;
}

/**
 * Зберігає зображення і повертає його адресу (/media/...).
 * prefix — початок імені файлу: "5-" для мода №5, "game-sandbox-rpg-" для гри.
 */
export async function saveImage(prefix, body) {
  if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, "Зображення не передано.");
  const ext = detectImageExt(body);
  if (!ext) throw new HttpError(400, "Підтримуються лише зображення PNG, JPG, WEBP або GIF.");
  const name = `${prefix}${randomUUID()}${ext}`;
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  await fs.writeFile(path.join(IMAGES_DIR, name), body);
  return `/media/${name}`;
}

/**
 * Видаляє завантажене зображення. Вбудовані картинки (assets/img/...) не чіпає.
 * Якщо задано prefix — видаляє лише файли з таким початком імені
 * (щоб мод випадково не видалив обкладинку гри, і навпаки).
 */
export async function removeImage(src, prefix = "") {
  if (typeof src !== "string" || !src.startsWith("/media/")) return;
  const name = path.basename(src);
  if (prefix && !name.startsWith(prefix)) return;
  await fs.rm(path.join(IMAGES_DIR, name), { force: true });
}
