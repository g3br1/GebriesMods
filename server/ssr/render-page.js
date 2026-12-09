// Серверний рендеринг сторінок (лабораторна 5).
// HTML-файл із public/ читається як шаблон, у місця <!--SSR:назва--> вставляється
// розмітка, згенерована React (renderToString). Тема (світла/темна) залежить від cookie
// "theme", а якщо її немає — від часу на сервері (нічна тема з 20:00 до 06:00).
import fs from "fs/promises";
import path from "path";
import React from "react";
import { renderToString } from "react-dom/server";
import { PUBLIC_DIR } from "../lib/paths.js";
import { readCollection } from "../lib/store.js";
import { parseCookies, parsePositiveInt, wrap } from "../lib/http.js";
import { presentMod } from "../routes/mods.js";
import {
  StatusWidget,
  PopularMods,
  ModHero,
  ModDetails,
  ModFiles,
  ModManage,
  ModNotFound,
  GamesGrid,
  GamesTableRows,
  GamesAdminBar,
} from "./components.js";
import { DEFAULT_GAME_COVER } from "../lib/catalog.js";

const h = React.createElement;

const isNightTime = (date) => {
  const hour = date.getHours();
  return hour >= 20 || hour < 6;
};

export function resolveTheme(req, now = new Date()) {
  const { theme } = parseCookies(req.headers.cookie || "");
  if (theme === "dark" || theme === "light") return { theme, source: "cookie" };
  return { theme: isNightTime(now) ? "dark" : "light", source: "time" };
}

export async function buildStatusProps(req) {
  const now = new Date();
  const [mods, comments, users] = await Promise.all(["mods", "comments", "users"].map(readCollection));
  const last = comments.at(-1);
  const { theme, source } = resolveTheme(req, now);
  return {
    hour: now.getHours(),
    theme,
    themeSource: source,
    user: req.session?.user || null,
    stats: {
      mods: mods.length,
      downloads: mods.reduce((s, m) => s + (m.downloads || 0), 0),
      comments: comments.length,
      authors: new Set(mods.map((m) => m.author)).size,
    },
    latestComment: last
      ? { ...last, modTitle: mods.find((m) => m.id === last.modId)?.title || "мода" }
      : null,
  };
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Для кожної сторінки — функція, що повертає вміст слотів.
const PAGE_SLOTS = {
  "index.html": async (req) => {
    const user = req.session?.user || null;
    const mods = (await readCollection("mods"))
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
      .slice(0, 6)
      .map((m) => presentMod(m, user));
    return {
      status: renderToString(h(StatusWidget, await buildStatusProps(req))),
      popular: renderToString(h(PopularMods, { mods })),
    };
  },

  "games.html": async (req) => {
    const [games, mods] = await Promise.all([readCollection("games"), readCollection("mods")]);
    const view = games.map((g) => ({
      ...g,
      cover: g.cover || DEFAULT_GAME_COVER,
      modCount: mods.filter((m) => m.gameId === g.id).length,
    }));
    return {
      "games-grid": renderToString(h(GamesGrid, { games: view })),
      "games-table": renderToString(h(GamesTableRows, { games: view })),
      "games-admin": req.session?.user?.role === "admin" ? renderToString(h(GamesAdminBar)) : "",
    };
  },

  "mod-details.html": async (req) => {
    const user = req.session?.user || null;
    const id = parsePositiveInt(req.query.id, 1);
    const mod = (await readCollection("mods")).find((m) => m.id === id);
    if (!mod) {
      return { httpStatus: 404, title: "Мод не знайдено — ModVault", "mod-hero": renderToString(h(ModNotFound)), modId: "" };
    }
    const view = presentMod(mod, user);
    return {
      title: `${view.title} — ModVault`,
      "mod-hero": renderToString(h(ModHero, { mod: view, user })),
      "mod-details": renderToString(h(ModDetails, { mod: view })),
      // Панель керування додаємо в ту саму бічну колонку, що й таблицю файлів
      "mod-files":
        renderToString(h(ModFiles, { mod: view })) + (view.canManage ? renderToString(h(ModManage, { mod: view })) : ""),
      modId: String(view.id),
    };
  },
};

export const renderPage = wrap(async (req, res, next) => {
  const name = req.path === "/" ? "index.html" : req.path.slice(1);
  if (!/^[a-z0-9-]+\.html$/i.test(name)) return next();

  let html;
  try {
    html = await fs.readFile(path.join(PUBLIC_DIR, name), "utf8");
  } catch {
    return next();
  }

  const { theme, source } = resolveTheme(req);
  html = html.replace(/<html([^>]*)>/i, `<html$1 data-theme="${theme}" data-theme-source="${source}">`);

  const slots = PAGE_SLOTS[name] ? await PAGE_SLOTS[name](req) : {};
  if (slots.title) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(slots.title)}</title>`);
  }
  html = html.replace(/<!--SSR:([a-z-]+)-->/gi, (_m, key) => slots[key] ?? "");

  res
    .status(slots.httpStatus || 200)
    .set("Cache-Control", "no-store")
    .type("html")
    .send(html);
});
