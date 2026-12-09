// Коментарі до модів. Зберігаються у server/data/comments.json.
// GET  /api/mods/:id/comments?page=&limit=  — порціями (номер сторінки передається GET-параметром)
// POST /api/mods/:id/comments               — новий коментар (лише авторизовані)
// PATCH/DELETE /api/comments/:id            — автор коментаря або адміністратор
import { Router } from "express";
import { readCollection, updateCollection, nextId } from "../lib/store.js";
import { HttpError, wrap, requireAuth, isAdmin, parsePositiveInt, paginate } from "../lib/http.js";

const router = Router();
const MAX_LEN = 500;

const canEdit = (comment, user) =>
  Boolean(user) &&
  (isAdmin(user) || String(comment.author).toLowerCase() === String(user.username).toLowerCase());

export const presentComment = (c, user) => ({
  id: c.id,
  modId: c.modId,
  author: c.author,
  text: c.text,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt || null,
  canEdit: canEdit(c, user),
});

function readText(body) {
  const text = String(body.text || "").trim().slice(0, MAX_LEN);
  if (!text) throw new HttpError(400, "Текст коментаря не може бути порожнім.");
  return text;
}

router.get(
  "/mods/:id/comments",
  wrap(async (req, res) => {
    const modId = parsePositiveInt(req.params.id);
    if (!modId) throw new HttpError(400, "Некоректний ідентифікатор мода.");
    const all = (await readCollection("comments")).filter((c) => c.modId === modId).reverse();
    const result = paginate(all, req.query.page, req.query.limit, { defaultLimit: 5, maxLimit: 50 });
    res.json({ ...result, items: result.items.map((c) => presentComment(c, req.session?.user)) });
  })
);

router.post(
  "/mods/:id/comments",
  requireAuth,
  wrap(async (req, res) => {
    const modId = parsePositiveInt(req.params.id);
    const mods = await readCollection("mods");
    if (!mods.some((m) => m.id === modId)) throw new HttpError(404, "Мод не знайдено.");
    const text = readText(req.body);
    const user = req.session.user;

    const comment = await updateCollection("comments", (all) => {
      const created = {
        id: nextId(all),
        modId,
        author: user.username,
        authorId: user.id,
        text,
        createdAt: new Date().toISOString(),
      };
      all.push(created);
      return created;
    });
    res.status(201).json({ comment: presentComment(comment, user) });
  })
);

router.patch(
  "/comments/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new HttpError(400, "Некоректний ідентифікатор коментаря.");
    const text = readText(req.body);
    const user = req.session.user;

    const comment = await updateCollection("comments", (all) => {
      const target = all.find((c) => c.id === id);
      if (!target) throw new HttpError(404, "Коментар не знайдено.");
      if (!canEdit(target, user)) throw new HttpError(403, "Ви можете редагувати лише власні коментарі.");
      target.text = text;
      target.updatedAt = new Date().toISOString();
      return target;
    });
    res.json({ comment: presentComment(comment, user) });
  })
);

router.delete(
  "/comments/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) throw new HttpError(400, "Некоректний ідентифікатор коментаря.");
    const user = req.session.user;

    await updateCollection("comments", (all) => {
      const index = all.findIndex((c) => c.id === id);
      if (index === -1) throw new HttpError(404, "Коментар не знайдено.");
      if (!canEdit(all[index], user)) throw new HttpError(403, "Ви можете видаляти лише власні коментарі.");
      all.splice(index, 1);
    });
    res.json({ deleted: true, id });
  })
);

export default router;
