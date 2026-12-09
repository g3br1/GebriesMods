// Форум (forum.html). Що показати, визначається параметрами адреси:
//   (нічого)      — розділи та останні теми
//   ?q=...        — пошук тем
//   ?category=id  — теми розділу (?page=N)
//   ?topic=id     — повідомлення теми (?page=N)
//   ?new=1        — форма нової теми (&category=id — розділ за замовчуванням)
(function () {
  "use strict";

  const root = document.getElementById("forum-root");
  if (!root) return;

  const esc = (s) => window.ModVault.escapeHtml(s);
  const params = new URLSearchParams(location.search);
  let user = null;
  let categories = [];

  // ---------- Допоміжне ----------
  async function api(url, { method = "GET", body } = {}) {
    let res;
    try {
      res = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error("Сервер недоступний. Перевірте з'єднання.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Помилка ${res.status}`), { status: res.status });
    return data;
  }

  const rtf = new Intl.RelativeTimeFormat("uk", { numeric: "auto" });
  const fullDate = new Intl.DateTimeFormat("uk-UA", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  function timeAgo(iso) {
    const diff = (new Date(iso) - Date.now()) / 1000;
    const steps = [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.35, "week"], [12, "month"], [Infinity, "year"]];
    let value = diff;
    for (const [size, unit] of steps) {
      if (Math.abs(value) < size) return rtf.format(Math.round(value), unit);
      value /= size;
    }
    return "";
  }
  const timeTag = (iso) => `<time datetime="${esc(iso)}" title="${esc(fullDate.format(new Date(iso)))}">${esc(timeAgo(iso))}</time>`;

  const link = (query) => {
    const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
    return `forum.html${qs ? `?${qs}` : ""}`;
  };

  const categoryById = (id) => categories.find((c) => c.id === id);

  /** Текст повідомлення: екранування, цитати (рядки з "> ") і клікабельні посилання. */
  function renderText(text) {
    const lines = String(text).split("\n");
    const out = [];
    let quote = null;
    let afterQuote = false;
    const flush = () => {
      if (!quote) return;
      const [first, ...rest] = quote;
      const cite = /^(.+) писав\(ла\):$/.exec(first);
      const body = (cite ? rest : quote).map(linkify).join("<br>");
      out.push(`<blockquote class="post-quote">${cite ? `<cite>${linkify(first)}</cite>` : ""}${body}</blockquote>`);
      quote = null;
      afterQuote = true;
    };
    for (const line of lines) {
      if (line.startsWith(">")) {
        (quote ||= []).push(line.replace(/^>\s?/, ""));
      } else {
        flush();
        if (afterQuote && !line.trim()) continue; // порожній рядок одразу після цитати не потрібен
        afterQuote = false;
        out.push(linkify(line) + "<br>");
      }
    }
    flush();
    return out.join("").replace(/(<br>)+$/, "");
  }

  function linkify(line) {
    return esc(line).replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" target="_blank" rel="nofollow noopener noreferrer">${url}</a>`);
  }

  function crumbs(items) {
    return `<nav class="breadcrumbs" aria-label="Хлібні крихти">${items
      .map(([label, href]) => (href ? `<a href="${href}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`))
      .join("")}</nav>`;
  }

  function pager(page, totalPages, makeHref) {
    if (totalPages <= 1) return "";
    const nums = [];
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) nums.push(p);
      else if (nums.at(-1) !== "…") nums.push("…");
    }
    return `<nav class="forum-pager" aria-label="Сторінки">${nums
      .map((p) =>
        p === "…"
          ? `<span class="forum-pager__gap">…</span>`
          : p === page
          ? `<span class="forum-pager__item is-current" aria-current="page">${p}</span>`
          : `<a class="forum-pager__item" href="${makeHref(p)}">${p}</a>`
      )
      .join("")}</nav>`;
  }

  function errorBox(err, retryLabel = "Спробувати ще") {
    return `<div class="alert" role="alert"><span>${esc(err.message)}</span>
      <button type="button" class="btn btn--small btn--ghost" data-reload>${retryLabel}</button></div>`;
  }

  function loginNotice(text) {
    const next = encodeURIComponent(location.pathname + location.search);
    return `<p class="alert alert--info"><span>${esc(text)}</span>
      <a class="btn btn--small btn--primary" href="auth.html?next=${next}">Увійти</a></p>`;
  }

  function topicBadges(t) {
    return `${t.pinned ? '<span class="forum-badge forum-badge--pin" title="Закріплена тема">📌 Закріплено</span>' : ""}${
      t.locked ? '<span class="forum-badge forum-badge--lock" title="Тему закрито">🔒 Закрито</span>' : ""
    }`;
  }

  function topicRows(items, { showCategory = false } = {}) {
    if (!items.length) return '<p class="empty-state">Тем поки немає.</p>';
    return `<ul class="topic-list">${items
      .map((t) => {
        const cat = categoryById(t.categoryId);
        return `<li class="topic-row${t.pinned ? " is-pinned" : ""}">
          <span class="avatar" aria-hidden="true">${esc(t.author.charAt(0))}</span>
          <div class="topic-row__main">
            <h3 class="topic-row__title">${topicBadges(t)}<a href="${link({ topic: t.id })}">${esc(t.title)}</a></h3>
            <p class="topic-row__meta">
              ${showCategory && cat ? `<a class="cat-chip" style="--cat:${cat.color}" href="${link({ category: cat.id })}">${esc(cat.title)}</a>` : ""}
              @${esc(t.author)} · ${timeTag(t.createdAt)}
            </p>
          </div>
          <dl class="topic-row__stats">
            <div><dt>Відповідей</dt><dd>${t.replies}</dd></div>
            <div><dt>Переглядів</dt><dd>${t.views}</dd></div>
          </dl>
          <p class="topic-row__last">Остання: <strong>@${esc(t.lastPostAuthor)}</strong><br>${timeTag(t.lastPostAt)}</p>
        </li>`;
      })
      .join("")}</ul>`;
  }

  // ---------- Перегляди ----------

  async function viewIndex() {
    const q = params.get("q") || "";
    document.getElementById("forum-q").value = q;
    const [, topics] = await Promise.all([loadCategories(), api(`/api/forum/topics?limit=10${q ? `&q=${encodeURIComponent(q)}` : ""}`)]);

    const catRows = categories
      .map(
        (c) => `<li class="forum-cat" style="--cat:${c.color}">
          <span class="forum-cat__dot" aria-hidden="true"></span>
          <div class="forum-cat__main">
            <h3><a href="${link({ category: c.id })}">${esc(c.title)}</a></h3>
            <p>${esc(c.description)}</p>
          </div>
          <dl class="topic-row__stats">
            <div><dt>Тем</dt><dd>${c.topics}</dd></div>
            <div><dt>Повідомлень</dt><dd>${c.posts}</dd></div>
          </dl>
          <p class="topic-row__last">${
            c.latest
              ? `<a href="${link({ topic: c.latest.topicId })}">${esc(c.latest.title)}</a><br>@${esc(c.latest.author)} · ${timeTag(c.latest.at)}`
              : "Ще немає тем"
          }</p>
        </li>`
      )
      .join("");

    root.innerHTML = q
      ? `<section class="panel" aria-labelledby="search-title">
          <div class="section__head"><h2 id="search-title">Результати пошуку «${esc(q)}»</h2><a href="forum.html">Скинути</a></div>
          ${topicRows(topics.items, { showCategory: true })}
        </section>`
      : `<div class="forum-actions">${newTopicButton()}</div>
        <section class="panel" aria-labelledby="cats-title">
          <h2 id="cats-title">Розділи</h2>
          <ul class="forum-cats">${catRows}</ul>
        </section>
        <section class="panel" aria-labelledby="latest-title">
          <h2 id="latest-title">Останні обговорення</h2>
          ${topicRows(topics.items, { showCategory: true })}
        </section>`;
  }

  async function viewCategory(categoryId) {
    await loadCategories();
    const cat = categoryById(categoryId);
    if (!cat) throw Object.assign(new Error("Такого розділу немає."), { status: 404 });
    const page = Number(params.get("page")) || 1;
    const data = await api(`/api/forum/topics?category=${cat.id}&page=${page}`);
    document.title = `${cat.title} — Форум G's Mods`;

    root.innerHTML = `
      ${crumbs([["Форум", "forum.html"], [cat.title]])}
      <div class="forum-cat-head" style="--cat:${cat.color}">
        <div><h2>${esc(cat.title)}</h2><p class="lead">${esc(cat.description)}</p></div>
        ${newTopicButton(cat)}
      </div>
      <section class="panel" aria-label="Теми розділу">
        ${topicRows(data.items)}
        ${pager(data.page, data.totalPages, (p) => link({ category: cat.id, page: p }))}
      </section>`;
  }

  function newTopicButton(cat) {
    if (cat?.adminOnly && user?.role !== "admin") return "";
    return `<a class="btn btn--primary" href="${link({ new: 1, category: cat?.id })}">＋ Нова тема</a>`;
  }

  async function viewNewTopic() {
    await loadCategories();
    document.title = "Нова тема — Форум G's Mods";
    const preselect = params.get("category") || "";
    if (!user) {
      root.innerHTML = crumbs([["Форум", "forum.html"], ["Нова тема"]]) + loginNotice("Створювати теми можуть лише авторизовані користувачі.");
      return;
    }
    const allowed = categories.filter((c) => !c.adminOnly || user.role === "admin");
    root.innerHTML = `
      ${crumbs([["Форум", "forum.html"], ["Нова тема"]])}
      <section class="panel forum-editor" aria-labelledby="new-title">
        <h2 id="new-title">Нова тема</h2>
        <form id="new-topic-form" novalidate>
          <div class="form-field">
            <label for="nt-category">Розділ</label>
            <select id="nt-category" name="categoryId" required>
              ${allowed.map((c) => `<option value="${c.id}"${c.id === preselect ? " selected" : ""}>${esc(c.title)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label for="nt-title">Заголовок</label>
            <input id="nt-title" name="title" maxlength="120" required placeholder="Коротко опишіть суть: «Re:Armory вилітає при старті на 1.21.4»">
          </div>
          <div class="form-field">
            <label for="nt-text">Повідомлення</label>
            <textarea id="nt-text" name="text" rows="9" maxlength="5000" required aria-describedby="nt-hint"></textarea>
            <small class="hint" id="nt-hint">Для помилок вкажіть версії гри та мода і список інших модів. Рядки, що починаються з «&gt; », стають цитатою.</small>
          </div>
          <div class="forum-editor__actions">
            <a class="btn btn--ghost" href="${preselect ? link({ category: preselect }) : "forum.html"}">Скасувати</a>
            <button type="submit" class="btn btn--primary">Опублікувати</button>
          </div>
          <p class="form-message" role="status" aria-live="polite"></p>
        </form>
      </section>`;

    const form = document.getElementById("new-topic-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = form.querySelector(".form-message");
      const body = Object.fromEntries(new FormData(form));
      if (body.title.trim().length < 5) return showMsg(msg, "Заголовок: щонайменше 5 символів.");
      if (body.text.trim().length < 10) return showMsg(msg, "Повідомлення: щонайменше 10 символів.");
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const { topic } = await api("/api/forum/topics", { method: "POST", body });
        location.assign(link({ topic: topic.id }));
      } catch (err) {
        showMsg(msg, err.message);
        btn.disabled = false;
      }
    });
  }

  async function viewTopic(topicId) {
    await loadCategories();
    const page = Number(params.get("page")) || 1;
    const data = await api(`/api/forum/topics/${topicId}?page=${page}`);
    const t = data.topic;
    const cat = categoryById(t.categoryId);
    document.title = `${t.title} — Форум G's Mods`;

    const modTools = t.canModerate
      ? `<button type="button" class="btn btn--ghost btn--small" data-topic-action="pin">${t.pinned ? "Відкріпити" : "📌 Закріпити"}</button>
         <button type="button" class="btn btn--ghost btn--small" data-topic-action="lock">${t.locked ? "Відкрити" : "🔒 Закрити"}</button>`
      : "";
    const deleteTool = data.canDeleteTopic
      ? `<button type="button" class="btn btn--danger btn--small" data-topic-action="delete">Видалити тему</button>`
      : "";

    const posts = data.items
      .map(
        (p, i) => `<article class="post${p.isFirst ? " post--first" : ""}" id="post-${p.id}" data-post-id="${p.id}">
          <aside class="post__author">
            <span class="avatar avatar--lg" aria-hidden="true">${esc(p.author.charAt(0))}</span>
            <strong>${esc(p.author)}</strong>
            ${p.author === t.author ? '<span class="role-badge">автор теми</span>' : ""}
          </aside>
          <div class="post__body">
            <header class="post__head">
              <span>${timeTag(p.createdAt)}${p.updatedAt ? ` · <em>ред. ${timeTag(p.updatedAt)}</em>` : ""}</span>
              <a class="post__num" href="#post-${p.id}">#${(data.page - 1) * data.limit + i + 1}</a>
            </header>
            <div class="post__text">${renderText(p.text)}</div>
            <footer class="post__actions">
              ${data.canReply ? `<button type="button" class="btn btn--ghost btn--small" data-post-action="quote">Цитувати</button>` : ""}
              ${p.canEdit ? `<button type="button" class="btn btn--ghost btn--small" data-post-action="edit">Редагувати</button>` : ""}
              ${p.canEdit && !p.isFirst ? `<button type="button" class="btn btn--danger btn--small" data-post-action="delete">Видалити</button>` : ""}
            </footer>
          </div>
        </article>`
      )
      .join("");

    const replyBlock = data.canReply
      ? `<section class="panel forum-editor" aria-labelledby="reply-title">
          <h2 id="reply-title">Ваша відповідь</h2>
          <form id="reply-form" novalidate>
            <label for="reply-text" class="visually-hidden">Текст відповіді</label>
            <textarea id="reply-text" name="text" rows="6" maxlength="5000" required placeholder="Напишіть відповідь…"></textarea>
            <div class="forum-editor__actions">
              <span class="hint" id="reply-chars">0 / 5000</span>
              <button type="submit" class="btn btn--primary">Відповісти</button>
            </div>
            <p class="form-message" role="status" aria-live="polite"></p>
          </form>
        </section>`
      : t.locked
      ? `<p class="alert alert--info">🔒 Тему закрито — нові відповіді неможливі.</p>`
      : loginNotice("Щоб відповісти, увійдіть в акаунт.");

    root.innerHTML = `
      ${crumbs([["Форум", "forum.html"], [cat?.title || t.categoryTitle, link({ category: t.categoryId })], [t.title]])}
      <div class="topic-head">
        <div>
          <h2 class="topic-head__title">${topicBadges(t)}${esc(t.title)}</h2>
          <p class="topic-row__meta">@${esc(t.author)} · ${timeTag(t.createdAt)} · відповідей: ${t.replies} · переглядів: ${t.views}</p>
        </div>
        <div class="topic-head__tools">${modTools}${deleteTool}</div>
      </div>
      <p class="form-message" id="topic-message" role="status" aria-live="polite"></p>
      <div class="post-list">${posts}</div>
      ${pager(data.page, data.totalPages, (p) => link({ topic: t.id, page: p }))}
      ${replyBlock}`;

    bindTopic(t, data);
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  }

  function bindTopic(topic, data) {
    const topicMsg = document.getElementById("topic-message");
    const replyForm = document.getElementById("reply-form");
    const replyText = document.getElementById("reply-text");

    // Дії модератора / автора з темою
    root.querySelectorAll("[data-topic-action]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const action = btn.dataset.topicAction;
        try {
          if (action === "delete") {
            if (!confirm("Видалити тему разом з усіма відповідями?")) return;
            await api(`/api/forum/topics/${topic.id}`, { method: "DELETE" });
            location.assign(link({ category: topic.categoryId }));
            return;
          }
          const body = action === "pin" ? { pinned: !topic.pinned } : { locked: !topic.locked };
          await api(`/api/forum/topics/${topic.id}`, { method: "PATCH", body });
          location.reload();
        } catch (err) {
          showMsg(topicMsg, err.message);
        }
      })
    );

    // Дії з повідомленнями — одним делегованим обробником
    root.querySelector(".post-list").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-post-action]");
      if (!btn) return;
      const article = btn.closest(".post");
      const postId = article.dataset.postId;
      const post = data.items.find((p) => String(p.id) === postId);

      if (btn.dataset.postAction === "quote" && replyText) {
        const quoted = post.text
          .split("\n")
          .filter((l) => !l.startsWith(">")) // вкладені цитати не повторюємо
          .map((l) => `> ${l}`)
          .join("\n");
        replyText.value = `${replyText.value ? `${replyText.value.trimEnd()}\n\n` : ""}> ${post.author} писав(ла):\n${quoted}\n\n`;
        replyText.dispatchEvent(new Event("input"));
        replyText.focus();
        replyText.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      if (btn.dataset.postAction === "delete") {
        if (!confirm("Видалити це повідомлення?")) return;
        try {
          await api(`/api/forum/posts/${postId}`, { method: "DELETE" });
          article.remove();
          showMsg(topicMsg, "Повідомлення видалено.", "success");
        } catch (err) {
          showMsg(topicMsg, err.message);
        }
      }

      if (btn.dataset.postAction === "edit") startEdit(article, post, topicMsg);
    });

    if (replyForm) {
      const chars = document.getElementById("reply-chars");
      replyText.addEventListener("input", () => (chars.textContent = `${replyText.value.length} / 5000`));
      replyForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const msg = replyForm.querySelector(".form-message");
        const text = replyText.value.trim();
        if (text.length < 2) return showMsg(msg, "Напишіть хоча б кілька слів.");
        const btn = replyForm.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          const res = await api(`/api/forum/topics/${topic.id}/posts`, { method: "POST", body: { text } });
          // Переходимо на останню сторінку теми, до щойно доданого повідомлення.
          const target = link({ topic: topic.id, page: res.lastPage > 1 ? res.lastPage : undefined });
          if (`forum.html${location.search}` === target) {
            location.hash = `post-${res.post.id}`;
            location.reload();
          } else {
            location.assign(`${target}#post-${res.post.id}`);
          }
        } catch (err) {
          showMsg(msg, err.message);
          btn.disabled = false;
        }
      });
    }
  }

  function startEdit(article, post, topicMsg) {
    const textBox = article.querySelector(".post__text");
    const actions = article.querySelector(".post__actions");
    const form = document.createElement("form");
    form.className = "post__edit";
    form.innerHTML = `<label class="visually-hidden" for="edit-${post.id}">Текст повідомлення</label>
      <textarea id="edit-${post.id}" rows="6" maxlength="5000"></textarea>
      <div class="forum-editor__actions">
        <button type="button" class="btn btn--ghost btn--small" data-cancel>Скасувати</button>
        <button type="submit" class="btn btn--primary btn--small">Зберегти</button>
      </div>`;
    const area = form.querySelector("textarea");
    area.value = post.text;
    textBox.hidden = true;
    actions.hidden = true;
    textBox.after(form);
    area.focus();

    form.querySelector("[data-cancel]").addEventListener("click", () => {
      form.remove();
      textBox.hidden = false;
      actions.hidden = false;
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const { post: updated } = await api(`/api/forum/posts/${post.id}`, { method: "PATCH", body: { text: area.value } });
        post.text = updated.text;
        textBox.innerHTML = renderText(updated.text);
        form.remove();
        textBox.hidden = false;
        actions.hidden = false;
        showMsg(topicMsg, "Повідомлення оновлено.", "success");
      } catch (err) {
        showMsg(topicMsg, err.message);
      }
    });
  }

  function showMsg(el, text, type = "error") {
    el.textContent = text;
    el.className = `form-message is-${type}`;
  }

  async function loadCategories() {
    if (!categories.length) categories = (await api("/api/forum/categories")).items;
    return categories;
  }

  // ---------- Старт ----------
  async function render() {
    try {
      user = await window.ModVault.getSession();
      if (params.get("topic")) await viewTopic(Number(params.get("topic")));
      else if (params.get("new")) await viewNewTopic();
      else if (params.get("category")) await viewCategory(params.get("category"));
      else await viewIndex();
    } catch (err) {
      root.innerHTML =
        err.status === 404
          ? `${crumbs([["Форум", "forum.html"], ["Не знайдено"]])}<section class="panel empty-state"><h2>Не знайдено</h2><p>${esc(err.message)}</p><a class="btn btn--primary" href="forum.html">До форуму</a></section>`
          : errorBox(err);
    }
  }

  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-reload]")) render();
  });

  render();
})();
