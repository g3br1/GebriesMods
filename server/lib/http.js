// Допоміжні функції для маршрутів: обгортка async-обробників, помилки, права доступу.
import { readCollection } from "./store.js";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Express 4 не ловить помилки з async-функцій — передаємо їх у next() самі. */
export const wrap = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

export function parseCookies(cookieHeader = "") {
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((acc, item) => {
      const idx = item.indexOf("=");
      if (idx > -1) {
        try {
          acc[item.slice(0, idx)] = decodeURIComponent(item.slice(idx + 1));
        } catch {
          acc[item.slice(0, idx)] = item.slice(idx + 1);
        }
      }
      return acc;
    }, {});
}

/** Публічне представлення користувача — без хешу пароля. */
export const toSessionUser = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email || "",
  role: user.role || "user",
});

/**
 * Синхронізує дані сесії з users.json на кожен запит:
 * якщо адміністратор змінив роль чи видалив акаунт — це одразу діє.
 */
export const syncSessionUser = wrap(async (req, _res, next) => {
  const sessionUser = req.session?.user;
  if (sessionUser) {
    const users = await readCollection("users");
    const fresh = users.find((u) => u.id === sessionUser.id);
    if (!fresh || fresh.blocked) {
      delete req.session.user;
    } else {
      req.session.user = toSessionUser(fresh);
    }
  }
  next();
});

export function requireAuth(req, _res, next) {
  if (!req.session?.user) {
    return next(new HttpError(401, "Потрібно увійти в акаунт."));
  }
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  const user = req.session?.user;
  if (!user) return next(new HttpError(401, "Потрібно увійти в акаунт."));
  if (!roles.includes(user.role)) {
    return next(new HttpError(403, "Недостатньо прав для цієї дії."));
  }
  next();
};

export const isAdmin = (user) => user?.role === "admin";

export function parsePositiveInt(value, fallback = null) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function paginate(list, pageRaw, limitRaw, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const limit = Math.min(maxLimit, Math.max(1, parseInt(limitRaw, 10) || defaultLimit));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(Math.max(1, parseInt(pageRaw, 10) || 1), totalPages);
  const start = (page - 1) * limit;
  return { items: list.slice(start, start + limit), page, limit, total, totalPages };
}
