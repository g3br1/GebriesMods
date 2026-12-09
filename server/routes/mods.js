// /api/games, /api/mods/* — каталог модів, файли (завантаження на сайт і з сайту),
// схвалення ("endorse") та звіти про помилки.
import express, { Router } from "express";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { readCollection, updateCollection, nextId } from "../lib/store.js";
import { HttpError, wrap, requireAuth, requireRole, isAdmin, parsePositiveInt, paginate } from "../lib/http.js";
import { CATEGORIES, findGame, DEFAULT_GAME_COVER } from "../lib/catalog.js";
import { imageBody, saveImage, removeImage } from "../lib/images.js";
import { UPLOADS_DIR } from "../lib/paths.js";

const router = Router();

const MAX_UPLOAD_MB = 50;
const ALLOWED_EXT = [".zip", ".7z", ".rar", ".jar", ".pak"];
const VERSION_RE = /^[\w.+-]{1,20}$/;
const SEVERITIES = ["minor", "gameplay", "crash"];

const MAX_GALLERY = 12;

// ---------- представлення ----------

export const canManageMod = (mod, user) =>
  Boolean(user) && (isAdmin(user) || (mod.authorId != null && mod.authorId === user.id));

export function presentMod(mod, user = null) {
  const files = [...(mod.files || [])].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  const game = findGame(mod.gameId);
  return {
    id: mod.id,
    title: mod.title,
    gameId: mod.gameId,
    gameTitle: game?.title || mod.gameId,
    category: mod.category,
    author: mod.author,
    authorId: mod.authorId ?? null,
    summary: mod.summary,
    description: mod.description,
    features: mod.features || [],
    installSteps: mod.installSteps || [],
    // Власна обкладинка мода; якщо її немає — обкладинка гри (завжди актуальна).
    cover: mod.cover || game?.cover || DEFAULT_GAME_COVER,
    hasCustomCover: Boolean(mod.cover),
    previews: (mod.previews || []).map((p) => ({ id: p.id, src: p.src, alt: p.alt })),
    downloads: mod.downloads || 0,
    endorsements: (mod.endorsedBy || []).length,
    endorsedByMe: Boolean(user) && (mod.endorsedBy || []).includes(user.id),
    canManage: canManageMod(mod, user),
    latestVersion: files[0]?.version || null,
    createdAt: mod.createdAt,
    updatedAt: mod.updatedAt || mod.createdAt,
    files: files.map((f, i) => ({
      id: f.id,
      version: f.version,
      gameVersion: f.gameVersion,
      fileName: f.fileName,
      size: f.size,
      uploadedAt: f.uploadedAt,
      status: i === 0 ? "Актуальна" : "Архівна",
      downloadUrl: `/api/mods/${mod.id}/files/${f.id}/download`,
    })),
  };
}

const SORTERS = {
  downloads: (a, b) => (b.downloads || 0) - (a.downloads || 0),
  endorsements: (a, b) => (b.endorsedBy?.length || 0) - (a.endorsedBy?.length || 0),
  new: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
  updated: (a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)),
};

async function getModOr404(id) {
  const mods = await readCollection("mods");
  const mod = mods.find((m) => m.id === id);
  if (!mod) throw new HttpError(404, "Мод не знайдено.");
  return mod;
}

const toLines = (value) =>
  (Array.isArray(value) ? value : String(value || "").split("\n"))
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 15)
    .map((s) => s.slice(0, 200));

// ---------- довідники ----------

router.get("/categories", (_req, res) => res.json({ items: CATEGORIES }));

// ---------- список і картка мода ----------

router.get(
  "/mods",
  wrap(async (req, res) => {
    const user = req.session?.user || null;
    const q = String(req.query.q || "").trim().toLowerCase();
    const game = String(req.query.game || "");
    const category = String(req.query.category || "");
    const sort = SORTERS[req.query.sort] ? req.query.sort : "downloads";
    const onlyMine = req.query.author === "me";

    let mods = await readCollection("mods");
    if (q) {
      mods = mods.filter((m) =>
        [m.title, m.summary, m.author].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }
    if (game) mods = mods.filter((m) => m.gameId === game);
    if (category) mods = mods.filter((m) => m.category === category);
    if (onlyMine) mods = user ? mods.filter((m) => m.authorId === user.id) : [];
    mods.sort(SORTERS[sort]);

    const result = paginate(mods, req.query.page, req.query.limit, { defaultLimit: 6, maxLimit: 30 });
    res.json({ ...result, sort, items: result.items.map((m) => presentMod(m, user)) });
  })
);

router.get(
  "/mods/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new HttpError(400, "Некоректний ідентифікатор мода.");
    const mod = await getModOr404(id);
    res.json({ mod: presentMod(mod, req.session?.user) });
  })
);

router.post(
  "/mods",
  requireRole("modder", "admin"),
  wrap(async (req, res) => {
    const user = req.session.user;
    const title = String(req.body.title || "").trim().slice(0, 80);
    const gameId = String(req.body.gameId || "");
    const category = CATEGORIES.includes(req.body.category) ? req.body.category : "Інше";
    const summary = String(req.body.summary || "").trim().slice(0, 160);
    const description = String(req.body.description || "").trim().slice(0, 4000);

    if (title.length < 3) throw new HttpError(400, "Назва мода має містити щонайменше 3 символи.");
    if (!findGame(gameId)) throw new HttpError(400, "Оберіть гру зі списку.");
    if (summary.length < 10) throw new HttpError(400, "Короткий опис — щонайменше 10 символів.");

    const now = new Date().toISOString();
    const mod = await updateCollection("mods", (mods) => {
      if (mods.some((m) => m.title.toLowerCase() === title.toLowerCase())) {
        throw new HttpError(409, "Мод із такою назвою вже існує.");
      }
      const created = {
        id: nextId(mods),
        title,
        gameId,
        category,
        author: user.username,
        authorId: user.id,
        summary,
        description,
        features: toLines(req.body.features),
        installSteps: toLines(req.body.installSteps),
        cover: null, // без власної обкладинки показується обкладинка гри
        downloads: 0,
        endorsedBy: [],
        files: [],
        createdAt: now,
        updatedAt: now,
      };
      mods.push(created);
      return created;
    });

    res.status(201).json({ mod: presentMod(mod, user) });
  })
);

router.delete(
  "/mods/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const removed = await updateCollection("mods", (mods) => {
      const index = mods.findIndex((m) => m.id === id);
      if (index === -1) throw new HttpError(404, "Мод не знайдено.");
      if (!canManageMod(mods[index], user)) throw new HttpError(403, "Видаляти мод може лише автор або адміністратор.");
      return mods.splice(index, 1)[0];
    });

    await Promise.all([
      ...(removed.files || []).map((f) => fs.rm(path.join(UPLOADS_DIR, f.storedName), { force: true })),
      removeImage(removed.cover, `${id}-`),
      ...(removed.previews || []).map((p) => removeImage(p.src, `${id}-`)),
    ]);
    await updateCollection("comments", (comments) => {
      for (let i = comments.length - 1; i >= 0; i--) {
        if (comments[i].modId === id) comments.splice(i, 1);
      }
    });

    res.json({ deleted: true, id });
  })
);

// ---------- файли ----------

// Файл приходить "сирим" тілом запиту (application/octet-stream), ім'я — у заголовку X-File-Name.
// Так не потрібна окрема бібліотека для multipart/form-data.
router.post(
  "/mods/:id/files",
  requireAuth,
  express.raw({ type: "application/octet-stream", limit: `${MAX_UPLOAD_MB}mb` }),
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const mod = await getModOr404(id);
    if (!canManageMod(mod, user)) throw new HttpError(403, "Додавати файли може лише автор мода або адміністратор.");

    let fileName;
    try {
      fileName = decodeURIComponent(String(req.get("X-File-Name") || ""));
    } catch {
      throw new HttpError(400, "Некоректне ім'я файлу.");
    }
    fileName = path.basename(fileName).replace(/[^\p{L}\d_.\- ]/gu, "_").slice(0, 120);
    const ext = path.extname(fileName).toLowerCase();
    const version = String(req.query.version || "").trim();
    const gameVersion = String(req.query.gameVersion || "").trim() || findGame(mod.gameId)?.gameVersion || "—";

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, "Файл порожній або не передано.");
    if (!ALLOWED_EXT.includes(ext)) throw new HttpError(400, `Дозволені формати: ${ALLOWED_EXT.join(", ")}.`);
    if (!VERSION_RE.test(version)) throw new HttpError(400, "Вкажіть версію мода, наприклад 1.0.0.");
    if (!VERSION_RE.test(gameVersion)) throw new HttpError(400, "Некоректна версія гри.");

    const storedName = `${id}-${randomUUID()}${ext}`;
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOADS_DIR, storedName), req.body);

    try {
      const updated = await updateCollection("mods", (mods) => {
        const target = mods.find((m) => m.id === id);
        if (!target) throw new HttpError(404, "Мод не знайдено.");
        if ((target.files || []).some((f) => f.version === version)) {
          throw new HttpError(409, `Версія ${version} уже завантажена.`);
        }
        const now = new Date().toISOString();
        target.files = target.files || [];
        target.files.push({
          id: nextId(target.files),
          version,
          gameVersion,
          fileName,
          storedName,
          size: req.body.length,
          uploadedAt: now,
        });
        target.updatedAt = now;
        return target;
      });
      res.status(201).json({ mod: presentMod(updated, user) });
    } catch (err) {
      await fs.rm(path.join(UPLOADS_DIR, storedName), { force: true });
      throw err;
    }
  })
);

router.get(
  "/mods/:id/files/:fileId/download",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const fileId = parsePositiveInt(req.params.fileId);
    const file = await updateCollection("mods", (mods) => {
      const mod = mods.find((m) => m.id === id);
      const found = mod?.files?.find((f) => f.id === fileId);
      if (!found) throw new HttpError(404, "Файл не знайдено.");
      mod.downloads = (mod.downloads || 0) + 1;
      return found;
    });

    const filePath = path.join(UPLOADS_DIR, file.storedName);
    try {
      await fs.access(filePath);
    } catch {
      throw new HttpError(410, "Файл відсутній на сервері.");
    }
    res.download(filePath, file.fileName);
  })
);

router.delete(
  "/mods/:id/files/:fileId",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const fileId = parsePositiveInt(req.params.fileId);
    const user = req.session.user;
    let storedName;
    const updated = await updateCollection("mods", (mods) => {
      const mod = mods.find((m) => m.id === id);
      if (!mod) throw new HttpError(404, "Мод не знайдено.");
      if (!canManageMod(mod, user)) throw new HttpError(403, "Недостатньо прав.");
      const index = (mod.files || []).findIndex((f) => f.id === fileId);
      if (index === -1) throw new HttpError(404, "Файл не знайдено.");
      storedName = mod.files.splice(index, 1)[0].storedName;
      return mod;
    });
    await fs.rm(path.join(UPLOADS_DIR, storedName), { force: true });
    res.json({ mod: presentMod(updated, user) });
  })
);

// ---------- обкладинка ----------
// Тіло запиту — сирі байти зображення (application/octet-stream), як і для архівів.

router.post(
  "/mods/:id/cover",
  requireAuth,
  imageBody,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const mod = await getModOr404(id);
    if (!canManageMod(mod, user)) throw new HttpError(403, "Змінювати обкладинку може лише автор мода або адміністратор.");

    const src = await saveImage(`${id}-`, req.body);
    let oldCover;
    try {
      const updated = await updateCollection("mods", (mods) => {
        const target = mods.find((m) => m.id === id);
        if (!target) throw new HttpError(404, "Мод не знайдено.");
        oldCover = target.cover;
        target.cover = src;
        target.updatedAt = new Date().toISOString();
        return target;
      });
      await removeImage(oldCover, `${id}-`);
      res.status(201).json({ mod: presentMod(updated, user) });
    } catch (err) {
      await removeImage(src);
      throw err;
    }
  })
);

// Повернути стандартну обкладинку гри.
router.delete(
  "/mods/:id/cover",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    let oldCover;
    const updated = await updateCollection("mods", (mods) => {
      const target = mods.find((m) => m.id === id);
      if (!target) throw new HttpError(404, "Мод не знайдено.");
      if (!canManageMod(target, user)) throw new HttpError(403, "Недостатньо прав.");
      oldCover = target.cover;
      target.cover = null; // повертаємось до обкладинки гри
      return target;
    });
    await removeImage(oldCover, `${id}-`);
    res.json({ mod: presentMod(updated, user) });
  })
);

// ---------- галерея скріншотів ----------

router.post(
  "/mods/:id/gallery",
  requireAuth,
  imageBody,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const mod = await getModOr404(id);
    if (!canManageMod(mod, user)) throw new HttpError(403, "Додавати скріншоти може лише автор мода або адміністратор.");
    if ((mod.previews || []).length >= MAX_GALLERY) throw new HttpError(400, `У галереї може бути щонайбільше ${MAX_GALLERY} зображень.`);

    const alt = String(req.query.alt || "").trim().slice(0, 120) || `Скріншот мода ${mod.title}`;
    const src = await saveImage(`${id}-`, req.body);
    try {
      let image;
      const updated = await updateCollection("mods", (mods) => {
        const target = mods.find((m) => m.id === id);
        if (!target) throw new HttpError(404, "Мод не знайдено.");
        target.previews = target.previews || [];
        if (target.previews.length >= MAX_GALLERY) throw new HttpError(400, `У галереї може бути щонайбільше ${MAX_GALLERY} зображень.`);
        image = { id: nextId(target.previews), src, alt };
        target.previews.push(image);
        target.updatedAt = new Date().toISOString();
        return target;
      });
      res.status(201).json({ image, mod: presentMod(updated, user) });
    } catch (err) {
      await removeImage(src);
      throw err;
    }
  })
);

router.delete(
  "/mods/:id/gallery/:imageId",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const imageId = parsePositiveInt(req.params.imageId);
    const user = req.session.user;
    let removed;
    const updated = await updateCollection("mods", (mods) => {
      const target = mods.find((m) => m.id === id);
      if (!target) throw new HttpError(404, "Мод не знайдено.");
      if (!canManageMod(target, user)) throw new HttpError(403, "Видаляти скріншоти може лише автор мода або адміністратор.");
      const index = (target.previews || []).findIndex((p) => p.id === imageId);
      if (index === -1) throw new HttpError(404, "Зображення не знайдено.");
      removed = target.previews.splice(index, 1)[0];
      return target;
    });
    await removeImage(removed.src, `${id}-`);
    res.json({ mod: presentMod(updated, user) });
  })
);

// ---------- схвалення ----------

router.post(
  "/mods/:id/endorse",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const mod = await updateCollection("mods", (mods) => {
      const target = mods.find((m) => m.id === id);
      if (!target) throw new HttpError(404, "Мод не знайдено.");
      target.endorsedBy = target.endorsedBy || [];
      const idx = target.endorsedBy.indexOf(user.id);
      if (idx === -1) target.endorsedBy.push(user.id);
      else target.endorsedBy.splice(idx, 1);
      return target;
    });
    const view = presentMod(mod, user);
    res.json({ endorsements: view.endorsements, endorsedByMe: view.endorsedByMe });
  })
);

// ---------- звіти про помилки ----------

router.post(
  "/mods/:id/reports",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    await getModOr404(id);
    const user = req.session?.user || null;
    const reporter = (user?.username || String(req.body.reporter || "").trim() || "Анонім").slice(0, 32);
    const severity = SEVERITIES.includes(req.body.severity) ? req.body.severity : "minor";
    const description = String(req.body.description || "").trim().slice(0, 2000);
    if (description.length < 10) throw new HttpError(400, "Опишіть помилку детальніше (щонайменше 10 символів).");

    const report = await updateCollection("reports", (reports) => {
      const created = {
        id: nextId(reports),
        modId: id,
        reporter,
        userId: user?.id ?? null,
        severity,
        description,
        status: "new",
        createdAt: new Date().toISOString(),
      };
      reports.push(created);
      return created;
    });
    res.status(201).json({ report });
  })
);

export default router;
