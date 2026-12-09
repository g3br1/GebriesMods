// /api/forum/* — форум: розділи, теми, повідомлення.
// Читати можуть усі, писати — лише авторизовані. Автор може редагувати/видаляти свої
// повідомлення, адміністратор — будь-які, а також закріплювати й закривати теми.
import { Router } from "express";
import { readCollection, updateCollection, nextId } from "../lib/store.js";
import { HttpError, wrap, requireAuth, requireRole, isAdmin, parsePositiveInt, paginate } from "../lib/http.js";

const router = Router();

export const FORUM_CATEGORIES = [
  { id: "news", title: "Новини та оголошення", description: "Правила, оновлення сайту, важливі анонси.", color: "#f0a540", adminOnly: true },
  { id: "general", title: "Загальне обговорення", description: "Усе про ігри та моди, що не підходить до інших розділів.", color: "#6cb8ff" },
  { id: "help", title: "Допомога зі встановлення", description: "Не запускається мод, конфлікти, вильоти — питайте тут.", color: "#ff6b6b" },
  { id: "modding", title: "Створення модів", description: "Інструменти, скрипти, моделі та поради для авторів.", color: "#5cc98a" },
  { id: "requests", title: "Запити модів", description: "Опишіть мод, якого бракує, — можливо, хтось його зробить.", color: "#c792ff" },
];

const POSTS_PER_PAGE = 10;
const findCategory = (id) => FORUM_CATEGORIES.find((c) => c.id === id) || null;

const canEditPost = (post, user) => Boolean(user) && (isAdmin(user) || post.authorId === user.id);

function readText(value, { min = 2, max = 5000, field = "Текст" } = {}) {
  const text = String(value || "").trim().slice(0, max);
  if (text.length < min) throw new HttpError(400, `${field}: щонайменше ${min} символи.`);
  return text;
}

const presentTopic = (t, user) => ({
  id: t.id,
  categoryId: t.categoryId,
  categoryTitle: findCategory(t.categoryId)?.title || t.categoryId,
  title: t.title,
  author: t.author,
  createdAt: t.createdAt,
  lastPostAt: t.lastPostAt,
  lastPostAuthor: t.lastPostAuthor,
  replies: Math.max(0, (t.postCount || 1) - 1),
  views: t.views || 0,
  pinned: Boolean(t.pinned),
  locked: Boolean(t.locked),
  canModerate: isAdmin(user),
});

const presentPost = (p, user, firstPostId) => ({
  id: p.id,
  topicId: p.topicId,
  author: p.author,
  text: p.text,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt || null,
  isFirst: p.id === firstPostId,
  canEdit: canEditPost(p, user),
});

// Закріплені — завжди зверху, далі — за останньою активністю.
const byActivity = (a, b) =>
  Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(b.lastPostAt).localeCompare(String(a.lastPostAt));

// ---------- розділи ----------

router.get(
  "/forum/categories",
  wrap(async (_req, res) => {
    const topics = await readCollection("forum-topics");
    const items = FORUM_CATEGORIES.map((c) => {
      const own = topics.filter((t) => t.categoryId === c.id).sort(byActivity);
      const latest = [...own].sort((a, b) => String(b.lastPostAt).localeCompare(String(a.lastPostAt)))[0];
      return {
        ...c,
        topics: own.length,
        posts: own.reduce((s, t) => s + (t.postCount || 1), 0),
        latest: latest
          ? { topicId: latest.id, title: latest.title, author: latest.lastPostAuthor, at: latest.lastPostAt }
          : null,
      };
    });
    res.json({ items });
  })
);

// ---------- теми ----------

router.get(
  "/forum/topics",
  wrap(async (req, res) => {
    const category = String(req.query.category || "");
    const q = String(req.query.q || "").trim().toLowerCase();
    let topics = await readCollection("forum-topics");
    if (category) topics = topics.filter((t) => t.categoryId === category);
    if (q) topics = topics.filter((t) => t.title.toLowerCase().includes(q));
    topics.sort(req.query.sort === "new" ? (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) : byActivity);
    const result = paginate(topics, req.query.page, req.query.limit, { defaultLimit: 15, maxLimit: 50 });
    res.json({ ...result, items: result.items.map((t) => presentTopic(t, req.session?.user)) });
  })
);

router.post(
  "/forum/topics",
  requireAuth,
  wrap(async (req, res) => {
    const user = req.session.user;
    const category = findCategory(String(req.body.categoryId || ""));
    if (!category) throw new HttpError(400, "Оберіть розділ форуму.");
    if (category.adminOnly && !isAdmin(user)) throw new HttpError(403, "У цьому розділі пишуть лише адміністратори.");
    const title = readText(req.body.title, { min: 5, max: 120, field: "Заголовок" });
    const text = readText(req.body.text, { min: 10, field: "Повідомлення" });
    const now = new Date().toISOString();

    const topic = await updateCollection("forum-topics", (topics) => {
      const created = {
        id: nextId(topics),
        categoryId: category.id,
        title,
        author: user.username,
        authorId: user.id,
        createdAt: now,
        lastPostAt: now,
        lastPostAuthor: user.username,
        postCount: 1,
        views: 0,
        pinned: false,
        locked: false,
      };
      topics.push(created);
      return created;
    });
    await updateCollection("forum-posts", (posts) => {
      posts.push({ id: nextId(posts), topicId: topic.id, author: user.username, authorId: user.id, text, createdAt: now });
    });
    res.status(201).json({ topic: presentTopic(topic, user) });
  })
);

router.get(
  "/forum/topics/:id",
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session?.user || null;
    // Кожен перегляд збільшує лічильник.
    const topic = await updateCollection("forum-topics", (topics) => {
      const t = topics.find((x) => x.id === id);
      if (!t) throw new HttpError(404, "Тему не знайдено.");
      t.views = (t.views || 0) + 1;
      return t;
    });
    const posts = (await readCollection("forum-posts")).filter((p) => p.topicId === id);
    const firstPostId = posts[0]?.id;
    const result = paginate(posts, req.query.page, POSTS_PER_PAGE, { defaultLimit: POSTS_PER_PAGE });
    res.json({
      topic: presentTopic(topic, user),
      canReply: Boolean(user) && (!topic.locked || isAdmin(user)),
      canDeleteTopic: Boolean(user) && (isAdmin(user) || (topic.authorId === user.id && posts.length === 1)),
      ...result,
      items: result.items.map((p) => presentPost(p, user, firstPostId)),
    });
  })
);

// Закріпити / закрити тему — лише адміністратор.
router.patch(
  "/forum/topics/:id",
  requireRole("admin"),
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const topic = await updateCollection("forum-topics", (topics) => {
      const t = topics.find((x) => x.id === id);
      if (!t) throw new HttpError(404, "Тему не знайдено.");
      if (req.body.pinned !== undefined) t.pinned = Boolean(req.body.pinned);
      if (req.body.locked !== undefined) t.locked = Boolean(req.body.locked);
      if (req.body.categoryId !== undefined) {
        if (!findCategory(req.body.categoryId)) throw new HttpError(400, "Невідомий розділ.");
        t.categoryId = req.body.categoryId;
      }
      return t;
    });
    res.json({ topic: presentTopic(topic, req.session.user) });
  })
);

// Видалити тему: адміністратор — будь-яку, автор — лише якщо на неї ще ніхто не відповів.
router.delete(
  "/forum/topics/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    await updateCollection("forum-topics", (topics) => {
      const index = topics.findIndex((t) => t.id === id);
      if (index === -1) throw new HttpError(404, "Тему не знайдено.");
      const t = topics[index];
      const ownEmpty = t.authorId === user.id && (t.postCount || 1) <= 1;
      if (!isAdmin(user) && !ownEmpty) {
        throw new HttpError(403, "Видалити тему може адміністратор або автор, поки немає відповідей.");
      }
      topics.splice(index, 1);
    });
    await updateCollection("forum-posts", (posts) => {
      for (let i = posts.length - 1; i >= 0; i--) if (posts[i].topicId === id) posts.splice(i, 1);
    });
    res.json({ deleted: true, id });
  })
);

// ---------- повідомлення ----------

async function refreshTopicStats(topicId) {
  const posts = (await readCollection("forum-posts")).filter((p) => p.topicId === topicId);
  const last = posts.at(-1);
  await updateCollection("forum-topics", (topics) => {
    const t = topics.find((x) => x.id === topicId);
    if (!t) return { skipWrite: true };
    t.postCount = posts.length;
    if (last) {
      t.lastPostAt = last.createdAt;
      t.lastPostAuthor = last.author;
    }
  });
  return posts.length;
}

router.post(
  "/forum/topics/:id/posts",
  requireAuth,
  wrap(async (req, res) => {
    const topicId = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const topic = (await readCollection("forum-topics")).find((t) => t.id === topicId);
    if (!topic) throw new HttpError(404, "Тему не знайдено.");
    if (topic.locked && !isAdmin(user)) throw new HttpError(403, "Тему закрито — нові відповіді неможливі.");
    const text = readText(req.body.text, { field: "Повідомлення" });

    const post = await updateCollection("forum-posts", (posts) => {
      const created = {
        id: nextId(posts),
        topicId,
        author: user.username,
        authorId: user.id,
        text,
        createdAt: new Date().toISOString(),
      };
      posts.push(created);
      return created;
    });
    const total = await refreshTopicStats(topicId);
    res.status(201).json({ post: presentPost(post, user), lastPage: Math.ceil(total / POSTS_PER_PAGE) });
  })
);

router.patch(
  "/forum/posts/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    const text = readText(req.body.text, { field: "Повідомлення" });
    const post = await updateCollection("forum-posts", (posts) => {
      const p = posts.find((x) => x.id === id);
      if (!p) throw new HttpError(404, "Повідомлення не знайдено.");
      if (!canEditPost(p, user)) throw new HttpError(403, "Редагувати можна лише власні повідомлення.");
      p.text = text;
      p.updatedAt = new Date().toISOString();
      return p;
    });
    res.json({ post: presentPost(post, user) });
  })
);

router.delete(
  "/forum/posts/:id",
  requireAuth,
  wrap(async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const user = req.session.user;
    let topicId;
    await updateCollection("forum-posts", (posts) => {
      const index = posts.findIndex((p) => p.id === id);
      if (index === -1) throw new HttpError(404, "Повідомлення не знайдено.");
      const p = posts[index];
      if (!canEditPost(p, user)) throw new HttpError(403, "Видаляти можна лише власні повідомлення.");
      if (posts.find((x) => x.topicId === p.topicId)?.id === p.id) {
        throw new HttpError(400, "Перше повідомлення не видаляється окремо — видаліть тему.");
      }
      topicId = p.topicId;
      posts.splice(index, 1);
    });
    await refreshTopicStats(topicId);
    res.json({ deleted: true, id });
  })
);

export default router;
