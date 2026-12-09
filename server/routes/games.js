// /api/games/* — каталог ігор.
// Читати може будь-хто; додавати, редагувати, міняти обкладинку й видаляти — лише адміністратор.
// Ігри зберігаються в server/data/games.json; після кожної зміни оновлюється кеш у catalog.js,
// яким користуються інші маршрути (findGame).
import { Router } from "express";
import { readCollection, updateCollection } from "../lib/store.js";
import { HttpError, wrap, requireRole } from "../lib/http.js";
import { CATEGORIES, DEFAULT_GAMES, DEFAULT_GAME_COVER, setGamesCache } from "../lib/catalog.js";
import { imageBody, saveImage, removeImage } from "../lib/images.js";

const router = Router();
const VERSION_RE = /^[\w.+-]{1,20}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------- допоміжне ----------

// Транслітерація для адреси гри: «Сталкер 2» → «stalker-2»
const TRANSLIT = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ye", ж: "zh", з: "z", и: "y", і: "i", ї: "yi",
  й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh",
  ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "yu", я: "ya", ё: "yo", ы: "y", э: "e", ъ: "",
};

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .split("")
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Перевіряє й нормалізує поля гри з тіла запиту. partial=true — для редагування (поля необов'язкові). */
function readGameFields(body, { partial = false } = {}) {
  const out = {};
  const has = (key) => body[key] !== undefined;

  if (!partial || has("title")) {
    const title = String(body.title || "").trim().slice(0, 60);
    if (title.length < 2) throw new HttpError(400, "Назва гри — щонайменше 2 символи.");
    out.title = title;
  }
  if (!partial || has("genre")) out.genre = String(body.genre || "").trim().slice(0, 30) || "Інше";
  if (!partial || has("gameVersion")) {
    const gameVersion = String(body.gameVersion || "").trim();
    if (gameVersion && !VERSION_RE.test(gameVersion)) throw new HttpError(400, "Версія гри: лише літери, цифри та . + - (наприклад 1.21.4).");
    out.gameVersion = gameVersion || "—";
  }
  if (!partial || has("loader")) out.loader = String(body.loader || "").trim().slice(0, 40) || "—";
  if (!partial || has("description")) out.description = String(body.description || "").trim().slice(0, 300);
  return out;
}

/** Гра для відповіді API + кількість модів. */
const presentGame = (game, mods) => ({
  ...game,
  cover: game.cover || DEFAULT_GAME_COVER,
  hasCustomCover: Boolean(game.cover && game.cover.startsWith("/media/")),
  modCount: mods.filter((m) => m.gameId === game.id).length,
});

/** Змінює games.json і одразу оновлює кеш. */
async function updateGames(mutator) {
  let snapshot;
  const result = await updateCollection("games", async (games) => {
    const res = await mutator(games);
    snapshot = games;
    return res;
  });
  setGamesCache([...snapshot]);
  return result;
}

/** Перший запуск: переносимо вбудований список ігор у games.json і заповнюємо кеш. */
export async function initGames() {
  let games = await readCollection("games");
  if (!games.length) {
    const now = new Date().toISOString();
    games = DEFAULT_GAMES.map((g) => ({ ...g, createdAt: now }));
    await updateCollection("games", (list) => {
      list.push(...games);
    });
  }
  setGamesCache(games);
}

async function findGameOr404(id) {
  const game = (await readCollection("games")).find((g) => g.id === id);
  if (!game) throw new HttpError(404, "Гру не знайдено.");
  return game;
}

// ---------- читання ----------

router.get(
  "/games",
  wrap(async (_req, res) => {
    const [games, mods] = await Promise.all([readCollection("games"), readCollection("mods")]);
    res.json({ items: games.map((g) => presentGame(g, mods)), categories: CATEGORIES });
  })
);

router.get(
  "/games/:id",
  wrap(async (req, res) => {
    const game = await findGameOr404(req.params.id);
    res.json({ game: presentGame(game, await readCollection("mods")) });
  })
);

// ---------- адміністратор ----------

router.post(
  "/games",
  requireRole("admin"),
  wrap(async (req, res) => {
    const fields = readGameFields(req.body);
    const wanted = String(req.body.id || "").trim().toLowerCase() || slugify(fields.title);
    if (!SLUG_RE.test(wanted)) {
      throw new HttpError(400, "Адреса гри (id): латинські літери, цифри та дефіс, наприклад «stalker-2».");
    }

    const game = await updateGames((games) => {
      if (games.some((g) => g.title.toLowerCase() === fields.title.toLowerCase())) {
        throw new HttpError(409, "Гра з такою назвою вже є.");
      }
      // Якщо адреса зайнята — додаємо номер: stalker-2, stalker-2-2 …
      let id = wanted;
      for (let n = 2; games.some((g) => g.id === id); n++) id = `${wanted}-${n}`;
      const created = { id, ...fields, cover: null, createdAt: new Date().toISOString() };
      games.push(created);
      return created;
    });
    res.status(201).json({ game: presentGame(game, []) });
  })
);

router.patch(
  "/games/:id",
  requireRole("admin"),
  wrap(async (req, res) => {
    const fields = readGameFields(req.body, { partial: true });
    const game = await updateGames((games) => {
      const target = games.find((g) => g.id === req.params.id);
      if (!target) throw new HttpError(404, "Гру не знайдено.");
      if (fields.title && games.some((g) => g !== target && g.title.toLowerCase() === fields.title.toLowerCase())) {
        throw new HttpError(409, "Гра з такою назвою вже є.");
      }
      Object.assign(target, fields, { updatedAt: new Date().toISOString() });
      return target;
    });
    res.json({ game: presentGame(game, await readCollection("mods")) });
  })
);

// Видалити гру можна лише тоді, коли до неї не прив'язано жодного мода.
router.delete(
  "/games/:id",
  requireRole("admin"),
  wrap(async (req, res) => {
    const id = req.params.id;
    const modCount = (await readCollection("mods")).filter((m) => m.gameId === id).length;
    if (modCount) {
      throw new HttpError(409, `До гри прив'язано модів: ${modCount}. Спершу видаліть їх.`);
    }
    const removed = await updateGames((games) => {
      const index = games.findIndex((g) => g.id === id);
      if (index === -1) throw new HttpError(404, "Гру не знайдено.");
      return games.splice(index, 1)[0];
    });
    await removeImage(removed.cover, `game-${id}-`);
    res.json({ deleted: true, id });
  })
);

// ---------- обкладинка гри ----------

router.post(
  "/games/:id/cover",
  requireRole("admin"),
  imageBody,
  wrap(async (req, res) => {
    const id = req.params.id;
    await findGameOr404(id);
    const src = await saveImage(`game-${id}-`, req.body);
    let oldCover;
    try {
      const game = await updateGames((games) => {
        const target = games.find((g) => g.id === id);
        if (!target) throw new HttpError(404, "Гру не знайдено.");
        oldCover = target.cover;
        target.cover = src;
        return target;
      });
      await removeImage(oldCover, `game-${id}-`);
      res.status(201).json({ game: presentGame(game, await readCollection("mods")) });
    } catch (err) {
      await removeImage(src);
      throw err;
    }
  })
);

router.delete(
  "/games/:id/cover",
  requireRole("admin"),
  wrap(async (req, res) => {
    const id = req.params.id;
    let oldCover;
    const game = await updateGames((games) => {
      const target = games.find((g) => g.id === id);
      if (!target) throw new HttpError(404, "Гру не знайдено.");
      oldCover = target.cover;
      target.cover = null;
      return target;
    });
    await removeImage(oldCover, `game-${id}-`);
    res.json({ game: presentGame(game, await readCollection("mods")) });
  })
);

export default router;
