// /api/admin/* — засоби керування для адміністратора: користувачі, коментарі, звіти, статистика.
// Усі маршрути доступні лише ролі admin.
import { Router } from "express";
import { readCollection, updateCollection } from "../lib/store.js";
import { HttpError, wrap, requireRole, parsePositiveInt, paginate } from "../lib/http.js";
import { ROLES } from "../lib/catalog.js";
import { presentComment } from "./comments.js";

const router = Router();
router.use(requireRole("admin"));

router.get(
  "/stats",
  wrap(async (_req, res) => {
    const [users, mods, comments, reports, games] = await Promise.all(
      ["users", "mods", "comments", "reports", "games"].map(readCollection)
    );
    res.json({
      games: games.length,
      users: users.length,
      modders: users.filter((u) => u.role === "modder").length,
      mods: mods.length,
      files: mods.reduce((sum, m) => sum + (m.files?.length || 0), 0),
      downloads: mods.reduce((sum, m) => sum + (m.downloads || 0), 0),
      comments: comments.length,
      openReports: reports.filter((r) => r.status !== "resolved").length,
    });
  })
);

// ---------- користувачі ----------

router.get(
  "/users",
  wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    let users = await readCollection("users");
    if (q) users = users.filter((u) => `${u.username} ${u.email}`.toLowerCase().includes(q));
    res.json({
      items: users.map(({ passwordHash, ...rest }) => ({ ...rest, blocked: Boolean(rest.blocked) })),
    });
  })
);

router.patch(
  "/users/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const me = req.session.user;
    const { role, blocked } = req.body;

    if (role !== undefined && !ROLES.includes(role)) throw new HttpError(400, "Невідома роль.");
    if (id === me.id && (role !== undefined || blocked !== undefined)) {
      throw new HttpError(400, "Не можна змінити роль чи заблокувати власний акаунт.");
    }

    const user = await updateCollection("users", (users) => {
      const target = users.find((u) => u.id === id);
      if (!target) throw new HttpError(404, "Користувача не знайдено.");
      if (role !== undefined) target.role = role;
      if (blocked !== undefined) target.blocked = Boolean(blocked);
      return target;
    });
    const { passwordHash, ...safe } = user;
    res.json({ user: safe });
  })
);

router.delete(
  "/users/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (id === req.session.user.id) throw new HttpError(400, "Не можна видалити власний акаунт.");
    await updateCollection("users", (users) => {
      const index = users.findIndex((u) => u.id === id);
      if (index === -1) throw new HttpError(404, "Користувача не знайдено.");
      users.splice(index, 1);
    });
    res.json({ deleted: true, id });
  })
);

// ---------- коментарі (модерація) ----------

router.get(
  "/comments",
  wrap(async (req, res) => {
    const [comments, mods] = await Promise.all([readCollection("comments"), readCollection("mods")]);
    const titles = new Map(mods.map((m) => [m.id, m.title]));
    const ordered = [...comments].reverse();
    const result = paginate(ordered, req.query.page, req.query.limit, { defaultLimit: 10 });
    res.json({
      ...result,
      items: result.items.map((c) => ({
        ...presentComment(c, req.session.user),
        modTitle: titles.get(c.modId) || "—",
      })),
    });
  })
);

// ---------- звіти про помилки ----------

router.get(
  "/reports",
  wrap(async (req, res) => {
    const status = req.query.status;
    const [reports, mods] = await Promise.all([readCollection("reports"), readCollection("mods")]);
    const titles = new Map(mods.map((m) => [m.id, m.title]));
    const filtered = reports.filter((r) => !status || r.status === status).reverse();
    res.json({ items: filtered.map((r) => ({ ...r, modTitle: titles.get(r.modId) || "—" })) });
  })
);

router.patch(
  "/reports/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const status = req.body.status === "resolved" ? "resolved" : "new";
    const report = await updateCollection("reports", (reports) => {
      const target = reports.find((r) => r.id === id);
      if (!target) throw new HttpError(404, "Звіт не знайдено.");
      target.status = status;
      return target;
    });
    res.json({ report });
  })
);

router.delete(
  "/reports/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    await updateCollection("reports", (reports) => {
      const index = reports.findIndex((r) => r.id === id);
      if (index === -1) throw new HttpError(404, "Звіт не знайдено.");
      reports.splice(index, 1);
    });
    res.json({ deleted: true, id });
  })
);

export default router;
