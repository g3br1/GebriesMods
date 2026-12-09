// Точка входу сервера ModVault.
// Структура:
//   lib/      — сховище JSON-файлів, шляхи, довідники, допоміжні функції HTTP
//   routes/   — REST API (auth, mods, comments, admin, widget)
//   ssr/      — серверні React-компоненти та вставка їх у HTML-сторінки
//   data/     — "база даних" у JSON-файлах
//   uploads/  — завантажені архіви модів
import express from "express";
import session from "express-session";
import bcrypt from "bcryptjs";
import path from "path";
import { createRequire } from "module";
import { existsSync } from "fs";

import { PUBLIC_DIR } from "./lib/paths.js";
import { IMAGES_DIR } from "./lib/images.js";
import { readCollection, updateCollection, nextId } from "./lib/store.js";
import { HttpError, syncSessionUser } from "./lib/http.js";
import authRoutes from "./routes/auth.js";
import modRoutes from "./routes/mods.js";
import commentRoutes from "./routes/comments.js";
import adminRoutes from "./routes/admin.js";
import widgetRoutes from "./routes/widget.js";
import forumRoutes from "./routes/forum.js";
import gameRoutes, { initGames } from "./routes/games.js";
import { renderPage } from "./ssr/render-page.js";
import openapi from "./openapi.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0"; // 0.0.0.0 — сайт доступний з інших комп'ютерів мережі

const app = express();
app.disable("x-powered-by");

app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "gebriemods.sid",
    secret: process.env.SESSION_SECRET || "gebriemods-dev-secret-key",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 },
  })
);
app.use(syncSessionUser);

// ---------- React для браузера (UMD-збірки з node_modules, без CDN) ----------
const require = createRequire(import.meta.url);
for (const pkg of ["react", "react-dom"]) {
  const umdDir = path.join(path.dirname(require.resolve(`${pkg}/package.json`)), "umd");
  if (existsSync(umdDir)) {
    app.use(`/vendor/${pkg}`, express.static(umdDir, { maxAge: "7d" }));
  } else {
    console.warn(`[vendor] ${pkg}/umd не знайдено — встановіть react@18 та react-dom@18 (npm install).`);
  }
}

// ---------- API ----------
app.get("/api/openapi.json", (_req, res) => res.json(openapi));
app.use("/api/auth", authRoutes);
app.use("/api", gameRoutes);
app.use("/api", modRoutes);
app.use("/api", commentRoutes);
app.use("/api", widgetRoutes);
app.use("/api", forumRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Такого API-ендпоїнта немає.")));

// ---------- Сторінки ----------
app.get("/", renderPage);
app.get(/^\/[a-z0-9-]+\.html$/i, renderPage);
// Зображення, завантажені авторами модів (обкладинки, скріншоти)
app.use("/media", express.static(IMAGES_DIR, { maxAge: "1d", index: false }));
app.use(express.static(PUBLIC_DIR, { index: false }));

// ---------- Помилки ----------
app.use((req, res) => {
  res.status(404).type("html").send(
    `<!DOCTYPE html><html lang="uk"><meta charset="UTF-8"><title>404 — ModVault</title>
     <link rel="stylesheet" href="/css/style.css"><body><main class="container">
     <section class="panel empty-state"><h1>404</h1><p>Сторінку не знайдено.</p>
     <a class="btn btn--primary" href="/">На головну</a></section></main></body></html>`
  );
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  if (err.type === "entity.too.large") message = "Файл або запит завеликий.";
  else if (err.type === "entity.parse.failed") message = "Некоректний JSON у тілі запиту.";
  else if (status >= 500) {
    console.error(err);
    message = "Внутрішня помилка сервера.";
  }
  if (!(err instanceof HttpError) && status < 400) status = 500;
  res.status(status).json({ error: message });
});

// ---------- Початкові дані ----------
async function seed() {
  // 0) Ігри: при першому запуску переносимо вбудований список у games.json.
  await initGames();

  // 1) Адміністратор: якщо його ще немає, створюємо admin / ADMIN_PASSWORD.
  const users = await readCollection("users");
  if (!users.some((u) => u.role === "admin")) {
    const password = process.env.ADMIN_PASSWORD || "admin12345";
    const passwordHash = await bcrypt.hash(password, 10);
    await updateCollection("users", (list) => {
      list.push({
        id: nextId(list),
        username: "admin",
        email: "admin@modvault.local",
        role: "admin",
        passwordHash,
        blocked: false,
        createdAt: new Date().toISOString(),
      });
    });
    console.log(`[seed] Створено адміністратора: admin / ${password} (змініть ADMIN_PASSWORD у продакшені)`);
  }

  // 2) Форум: якщо тем ще немає — закріплена тема з правилами від адміністратора.
  const topics = await readCollection("forum-topics");
  if (!topics.length) {
    const admin = (await readCollection("users")).find((u) => u.role === "admin");
    const now = new Date().toISOString();
    await updateCollection("forum-topics", (list) => {
      list.push({
        id: 1, categoryId: "news", title: "Правила форуму G's Mods", author: admin.username, authorId: admin.id,
        createdAt: now, lastPostAt: now, lastPostAuthor: admin.username, postCount: 1, views: 0, pinned: true, locked: true,
      });
    });
    await updateCollection("forum-posts", (list) => {
      list.push({
        id: nextId(list), topicId: 1, author: admin.username, authorId: admin.id, createdAt: now,
        text: [
          "Ласкаво просимо на форум!",
          "",
          "1. Пишіть у розділ, що відповідає темі. Питання про встановлення — у «Допомога зі встановлення».",
          "2. Перш ніж створити тему, скористайтеся пошуком — можливо, відповідь уже є.",
          "3. У темі про помилку вкажіть версію гри, версію мода та список інших встановлених модів.",
          "4. Без образ, спаму та посилань на піратські збірки.",
          "",
          "Щоб процитувати когось, натисніть «Цитувати» під повідомленням.",
        ].join("\n"),
      });
    });
  }

  // 3) Скріншоти без id (старі дані) отримують id — потрібні для видалення окремих зображень.
  await updateCollection("mods", (list) => {
    let changed = false;
    for (const mod of list) {
      (mod.previews || []).forEach((p, i) => {
        if (!p.id) {
          p.id = i + 1;
          changed = true;
        }
      });
    }
    return { skipWrite: !changed };
  });

  // 4) Старі коментарі без modId прив'язуємо до першого мода.
  await updateCollection("comments", (list) => {
    let changed = false;
    for (const c of list) {
      if (!c.modId) {
        c.modId = 1;
        changed = true;
      }
    }
    return { skipWrite: !changed };
  });
}

await seed();
app.listen(PORT, HOST, () => {
  console.log(`ModVault запущено: http://localhost:${PORT}`);
  console.log(`Документація API: http://localhost:${PORT}/api-docs.html`);
});
