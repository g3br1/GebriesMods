// #/admin/:tab — панель адміністратора: огляд, користувачі, моди, коментарі, звіти.
// Вкладки — це вкладені маршрути (#/admin/users, #/admin/reports …).
import { h, api, apiUpload, checkImageFile, useApi, useState, fmtDate, fmtNumber, useSession } from "../core.js";
import { Link } from "../router.js";
import { PageHead, Spinner, ErrorBox, Empty } from "../components/ui.js";

const TABS = [
  ["overview", "Огляд"],
  ["users", "Користувачі"],
  ["games", "Ігри"],
  ["mods", "Моди"],
  ["comments", "Коментарі"],
  ["reports", "Звіти про помилки"],
];

const SEVERITY = { minor: "Незначна", gameplay: "Геймплей", crash: "Виліт" };

/** Обгортка для дій: показує помилку і перезавантажує дані після успіху. */
function useAction(reload) {
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const run = async (fn, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setError(null);
    setPending(true);
    try {
      await fn();
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  };
  return { run, error, pending };
}

function Overview() {
  const { data, error, loading, reload } = useApi("/api/admin/stats");
  if (loading) return h(Spinner);
  if (error) return h(ErrorBox, { error, onRetry: reload });
  const cards = [
    ["Ігор", data.games],
    ["Користувачів", data.users],
    ["Авторів модів", data.modders],
    ["Модів", data.mods],
    ["Файлів", data.files],
    ["Завантажень", data.downloads],
    ["Коментарів", data.comments],
    ["Відкритих звітів", data.openReports],
  ];
  return h(
    "div",
    { className: "stat-grid" },
    cards.map(([label, value]) =>
      h("div", { className: "stat panel", key: label, style: { marginBottom: 0 } },
        h("div", { className: "stat__label" }, label),
        h("div", { className: "stat__value" }, fmtNumber(value)))
    )
  );
}

function Users() {
  const { user: me } = useSession();
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useApi(`/api/admin/users?q=${encodeURIComponent(q)}`);
  const action = useAction(reload);

  return h(
    "div",
    null,
    h("label", { className: "visually-hidden", htmlFor: "admin-user-q" }, "Пошук користувача"),
    h("input", { id: "admin-user-q", type: "search", placeholder: "Пошук за логіном або email", value: q, onChange: (e) => setQ(e.target.value), style: { marginBottom: "16px" } }),
    h(ErrorBox, { error: error || action.error, onRetry: error ? reload : null }),
    loading && !data
      ? h(Spinner)
      : h(
          "div",
          { className: "table-wrap panel" },
          h(
            "table",
            { className: "versions-table admin-table" },
            h("caption", { className: "visually-hidden" }, "Користувачі сайту"),
            h("thead", null, h("tr", null, ["Логін", "Email", "Роль", "Зареєстровано", "Дії"].map((t) => h("th", { key: t, scope: "col" }, t)))),
            h(
              "tbody",
              null,
              (data?.items || []).map((u) => {
                const self = u.id === me?.id;
                return h(
                  "tr",
                  { key: u.id, className: u.blocked ? "row-muted" : undefined },
                  h("th", { scope: "row" }, u.username, self ? " (ви)" : "", u.blocked ? " · заблоковано" : ""),
                  h("td", null, u.email),
                  h(
                    "td",
                    null,
                    h("label", { className: "visually-hidden", htmlFor: `role-${u.id}` }, `Роль ${u.username}`),
                    h(
                      "select",
                      {
                        id: `role-${u.id}`,
                        value: u.role,
                        disabled: self || action.pending,
                        onChange: (e) => action.run(() => api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { role: e.target.value } })),
                      },
                      h("option", { value: "user" }, "Користувач"),
                      h("option", { value: "modder" }, "Автор модів"),
                      h("option", { value: "admin" }, "Адміністратор")
                    )
                  ),
                  h("td", null, fmtDate(u.createdAt)),
                  h(
                    "td",
                    null,
                    h("button", {
                      type: "button",
                      className: "btn btn--ghost btn--small",
                      disabled: self || action.pending,
                      onClick: () => action.run(() => api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { blocked: !u.blocked } })),
                    }, u.blocked ? "Розблокувати" : "Заблокувати"),
                    h("button", {
                      type: "button",
                      className: "btn btn--danger btn--small",
                      disabled: self || action.pending,
                      onClick: () => action.run(() => api(`/api/admin/users/${u.id}`, { method: "DELETE" }), `Видалити користувача ${u.username}?`),
                    }, "Видалити")
                  )
                );
              })
            )
          )
        )
  );
}

// ---------- Ігри: додавання, редагування, обкладинка, видалення ----------

const EMPTY_GAME = { title: "", id: "", genre: "", gameVersion: "", loader: "", description: "" };

function Games() {
  const { data, error, loading, reload } = useApi("/api/games");
  const action = useAction(reload);
  const [editing, setEditing] = useState(null); // null — нова гра, інакше id гри, яку редагуємо
  const [form, setForm] = useState(EMPTY_GAME);
  const [cover, setCover] = useState(null);
  const [fileKey, setFileKey] = useState(0); // зміна key очищає поле вибору файлу
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { type: "success" | "error", text }

  const games = data?.items || [];
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function reset() {
    setEditing(null);
    setForm(EMPTY_GAME);
    setCover(null);
    setFileKey((k) => k + 1);
  }

  function startEdit(game) {
    setEditing(game.id);
    setForm({
      title: game.title,
      id: game.id,
      genre: game.genre || "",
      gameVersion: game.gameVersion === "—" ? "" : game.gameVersion,
      loader: game.loader === "—" ? "" : game.loader,
      description: game.description || "",
    });
    setCover(null);
    setFileKey((k) => k + 1);
    setMessage(null);
    document.getElementById("game-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setMessage(null);
    if (form.title.trim().length < 2) return setMessage({ type: "error", text: "Назва гри — щонайменше 2 символи." });
    if (cover) {
      const problem = checkImageFile(cover);
      if (problem) return setMessage({ type: "error", text: problem });
    }

    setBusy(true);
    try {
      const body = { title: form.title, genre: form.genre, gameVersion: form.gameVersion, loader: form.loader, description: form.description };
      const { game } = editing
        ? await api(`/api/games/${editing}`, { method: "PATCH", body })
        : await api("/api/games", { method: "POST", body: { ...body, id: form.id } });
      if (cover) await apiUpload(`/api/games/${game.id}/cover`, cover);
      setMessage({ type: "success", text: editing ? `Гру «${game.title}» оновлено.` : `Гру «${game.title}» додано (адреса: ${game.id}).` });
      reset();
      reload();
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return h(
    "div",
    null,
    // --- форма ---
    h(
      "form",
      { id: "game-form", className: "panel", onSubmit, noValidate: true, "aria-busy": busy },
      h("h2", null, editing ? `Редагування: ${form.title || editing}` : "Нова гра"),
      h(
        "fieldset",
        { disabled: busy, style: { border: 0, padding: 0, margin: 0 } },
        h("legend", { className: "visually-hidden" }, "Дані гри"),
        h(
          "div",
          { className: "form-grid" },
          h("div", { className: "form-field" },
            h("label", { htmlFor: "g-title" }, "Назва"),
            h("input", { id: "g-title", maxLength: 60, value: form.title, onChange: set("title"), placeholder: "Наприклад: Stalker 2" })),
          h("div", { className: "form-field" },
            h("label", { htmlFor: "g-id" }, "Адреса (id)"),
            h("input", {
              id: "g-id",
              maxLength: 40,
              value: form.id,
              onChange: set("id"),
              disabled: Boolean(editing),
              placeholder: "stalker-2",
              "aria-describedby": "g-id-hint",
            }),
            h("small", { className: "hint", id: "g-id-hint" }, editing ? "Адресу не можна змінити — на неї посилаються моди." : "Латиницею. Якщо порожньо — створиться з назви.")),
          h("div", { className: "form-field" },
            h("label", { htmlFor: "g-genre" }, "Жанр"),
            h("input", { id: "g-genre", maxLength: 30, value: form.genre, onChange: set("genre"), placeholder: "RPG, Action, Simulator…" })),
          h("div", { className: "form-field" },
            h("label", { htmlFor: "g-version" }, "Актуальна версія гри"),
            h("input", { id: "g-version", maxLength: 20, value: form.gameVersion, onChange: set("gameVersion"), placeholder: "1.0.0" })),
          h("div", { className: "form-field span-2" },
            h("label", { htmlFor: "g-loader" }, "Завантажувач модів"),
            h("input", { id: "g-loader", maxLength: 40, value: form.loader, onChange: set("loader"), placeholder: "Fabric / Forge, Script Hook, вбудований…" })),
          h("div", { className: "form-field span-2" },
            h("label", { htmlFor: "g-description" }, "Короткий опис"),
            h("textarea", { id: "g-description", rows: 3, maxLength: 300, value: form.description, onChange: set("description") }),
            h("small", { className: "hint" }, `${form.description.length} / 300 · показується на картці гри`)),
          h("div", { className: "form-field span-2" },
            h("label", { htmlFor: "g-cover" }, editing ? "Нова обкладинка (необов'язково)" : "Обкладинка (необов'язково)"),
            h("input", {
              id: "g-cover",
              key: fileKey,
              type: "file",
              accept: "image/png,image/jpeg,image/webp,image/gif",
              onChange: (e) => setCover(e.target.files[0] || null),
            }),
            h("small", { className: "hint" }, "PNG, JPG, WEBP або GIF до 5 МБ, краще 16:9. Обкладинка гри показується й на модах без власної обкладинки."))
        ),
        h(
          "div",
          { className: "manage-form__actions", style: { marginTop: "20px" } },
          h("button", { type: "submit", className: "btn btn--primary" }, busy ? "Зберігаємо…" : editing ? "Зберегти зміни" : "＋ Додати гру"),
          editing ? h("button", { type: "button", className: "btn btn--ghost", onClick: reset }, "Скасувати") : null
        ),
        message ? h("p", { className: `form-message is-${message.type}`, role: "status" }, message.text) : null
      )
    ),

    // --- список ігор ---
    h(ErrorBox, { error: error || action.error, onRetry: error ? reload : null }),
    loading && !data
      ? h(Spinner)
      : h(
          "div",
          { className: "table-wrap panel" },
          h(
            "table",
            { className: "versions-table admin-table" },
            h("caption", { className: "visually-hidden" }, "Ігри"),
            h("thead", null, h("tr", null, ["", "Назва", "Жанр", "Версія", "Завантажувач", "Модів", "Дії"].map((t, i) => h("th", { key: i, scope: "col" }, t)))),
            h(
              "tbody",
              null,
              games.map((g) =>
                h(
                  "tr",
                  { key: g.id, className: editing === g.id ? "row-active" : undefined },
                  h("td", null, h("img", { className: "admin-thumb", src: g.cover, alt: "", width: 64, height: 36 })),
                  h("th", { scope: "row" }, h("a", { href: `#/mods?game=${g.id}` }, g.title), h("div", { className: "hint" }, g.id)),
                  h("td", null, g.genre),
                  h("td", null, g.gameVersion),
                  h("td", null, g.loader),
                  h("td", null, fmtNumber(g.modCount)),
                  h(
                    "td",
                    { className: "admin-actions" },
                    h("button", { type: "button", className: "btn btn--ghost btn--small", onClick: () => startEdit(g) }, "Редагувати"),
                    g.hasCustomCover
                      ? h("button", {
                          type: "button",
                          className: "btn btn--ghost btn--small",
                          disabled: action.pending,
                          onClick: () => action.run(() => api(`/api/games/${g.id}/cover`, { method: "DELETE" }), `Прибрати обкладинку гри «${g.title}»?`),
                        }, "Без обкладинки")
                      : null,
                    h("button", {
                      type: "button",
                      className: "btn btn--danger btn--small",
                      disabled: action.pending || g.modCount > 0,
                      title: g.modCount > 0 ? "Спершу видаліть моди цієї гри" : "Видалити гру",
                      onClick: () => action.run(() => api(`/api/games/${g.id}`, { method: "DELETE" }), `Видалити гру «${g.title}»?`),
                    }, "Видалити")
                  )
                )
              )
            )
          )
        )
  );
}

function Mods() {
  const { data, error, loading, reload } = useApi("/api/mods?limit=30&sort=new");
  const action = useAction(reload);
  if (loading && !data) return h(Spinner);
  return h(
    "div",
    null,
    h(ErrorBox, { error: error || action.error, onRetry: error ? reload : null }),
    h(
      "div",
      { className: "table-wrap panel" },
      h(
        "table",
        { className: "versions-table admin-table" },
        h("caption", { className: "visually-hidden" }, "Моди"),
        h("thead", null, h("tr", null, ["Назва", "Гра", "Автор", "Файлів", "Завантажень", "Дії"].map((t) => h("th", { key: t, scope: "col" }, t)))),
        h(
          "tbody",
          null,
          (data?.items || []).map((m) =>
            h(
              "tr",
              { key: m.id },
              h("th", { scope: "row" }, h("a", { href: `mod-details.html?id=${m.id}` }, m.title)),
              h("td", null, m.gameTitle),
              h("td", null, `@${m.author}`),
              h("td", null, m.files.length),
              h("td", null, fmtNumber(m.downloads)),
              h(
                "td",
                null,
                h("a", { className: "btn btn--ghost btn--small", href: `#/upload?mod=${m.id}` }, "＋ Версія"),
                h("button", {
                  type: "button",
                  className: "btn btn--danger btn--small",
                  disabled: action.pending,
                  onClick: () => action.run(() => api(`/api/mods/${m.id}`, { method: "DELETE" }), `Видалити мод «${m.title}» разом з файлами та коментарями?`),
                }, "Видалити")
              )
            )
          )
        )
      )
    )
  );
}

function Comments() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/api/admin/comments?page=${page}&limit=10`);
  const action = useAction(reload);
  if (loading && !data) return h(Spinner);
  return h(
    "div",
    null,
    h(ErrorBox, { error: error || action.error, onRetry: error ? reload : null }),
    data && !data.items.length ? h(Empty, null, "Коментарів немає.") : null,
    h(
      "ul",
      { className: "comment-list panel" },
      (data?.items || []).map((c) =>
        h(
          "li",
          { className: "comment", key: c.id },
          h("span", { className: "avatar", "aria-hidden": "true" }, c.author.charAt(0)),
          h(
            "div",
            null,
            h(
              "div",
              { className: "comment__head" },
              h("strong", null, c.author),
              h("span", { className: "comment__date" }, `${fmtDate(c.createdAt)} · до `, h("a", { href: `mod-details.html?id=${c.modId}` }, c.modTitle))
            ),
            h("p", { className: "comment__text" }, c.text),
            h("button", {
              type: "button",
              className: "btn btn--danger btn--small",
              disabled: action.pending,
              onClick: () => action.run(() => api(`/api/comments/${c.id}`, { method: "DELETE" }), "Видалити коментар?"),
            }, "Видалити")
          )
        )
      )
    ),
    data && data.totalPages > 1
      ? h(
          "nav",
          { className: "pager", "aria-label": "Сторінки коментарів" },
          h("button", { type: "button", className: "btn btn--ghost btn--small", disabled: page <= 1, onClick: () => setPage(page - 1) }, "← Новіші"),
          h("span", null, `Сторінка ${data.page} з ${data.totalPages}`),
          h("button", { type: "button", className: "btn btn--ghost btn--small", disabled: page >= data.totalPages, onClick: () => setPage(page + 1) }, "Старіші →")
        )
      : null
  );
}

function Reports() {
  const [status, setStatus] = useState("new");
  const { data, error, loading, reload } = useApi(`/api/admin/reports${status ? `?status=${status}` : ""}`);
  const action = useAction(reload);
  return h(
    "div",
    null,
    h(
      "div",
      { className: "chip-list", style: { marginBottom: "16px" } },
      [["new", "Нові"], ["resolved", "Вирішені"], ["", "Усі"]].map(([value, label]) =>
        h("button", {
          key: value,
          type: "button",
          className: `chip${status === value ? " is-active" : ""}`,
          "aria-pressed": status === value,
          onClick: () => setStatus(value),
          style: { background: "transparent", cursor: "pointer", font: "inherit" },
        }, label)
      )
    ),
    h(ErrorBox, { error: error || action.error, onRetry: error ? reload : null }),
    loading && !data
      ? h(Spinner)
      : data && !data.items.length
      ? h(Empty, null, "Звітів немає.")
      : h(
          "div",
          { className: "table-wrap panel" },
          h(
            "table",
            { className: "versions-table admin-table" },
            h("caption", { className: "visually-hidden" }, "Звіти про помилки"),
            h("thead", null, h("tr", null, ["Мод", "Від", "Критичність", "Опис", "Дата", "Дії"].map((t) => h("th", { key: t, scope: "col" }, t)))),
            h(
              "tbody",
              null,
              (data?.items || []).map((r) =>
                h(
                  "tr",
                  { key: r.id, className: r.status === "resolved" ? "row-muted" : undefined },
                  h("th", { scope: "row" }, h("a", { href: `mod-details.html?id=${r.modId}` }, r.modTitle)),
                  h("td", null, r.reporter),
                  h("td", null, h("span", { className: `status ${r.severity === "crash" ? "status--new" : "status--old"}` }, SEVERITY[r.severity])),
                  h("td", { style: { maxWidth: "320px", whiteSpace: "pre-wrap" } }, r.description),
                  h("td", null, fmtDate(r.createdAt)),
                  h(
                    "td",
                    null,
                    h("button", {
                      type: "button",
                      className: "btn btn--ghost btn--small",
                      disabled: action.pending,
                      onClick: () => action.run(() => api(`/api/admin/reports/${r.id}`, { method: "PATCH", body: { status: r.status === "resolved" ? "new" : "resolved" } })),
                    }, r.status === "resolved" ? "Відкрити знову" : "Вирішено"),
                    h("button", {
                      type: "button",
                      className: "btn btn--danger btn--small",
                      disabled: action.pending,
                      onClick: () => action.run(() => api(`/api/admin/reports/${r.id}`, { method: "DELETE" }), "Видалити звіт?"),
                    }, "✕")
                  )
                )
              )
            )
          )
        )
  );
}

const PANELS = { overview: Overview, users: Users, games: Games, mods: Mods, comments: Comments, reports: Reports };

export default function AdminPage({ params }) {
  const { user, ready } = useSession();
  const tab = PANELS[params.tab] ? params.tab : "overview";

  if (!ready) return h(Spinner);
  if (user?.role !== "admin") {
    return h(
      "section",
      { className: "panel empty-state" },
      h("h1", null, "Доступ заборонено"),
      h("p", null, "Панель доступна лише адміністраторам."),
      user ? null : h("a", { className: "btn btn--primary", href: "auth.html?next=/app.html%23/admin" }, "Увійти")
    );
  }

  return h(
    "section",
    { "aria-labelledby": "admin-title" },
    h(PageHead, { title: h("span", { id: "admin-title" }, "Адмін-панель") }),
    h(
      "nav",
      { "aria-label": "Розділи адмін-панелі" },
      h("ul", { className: "subnav" }, TABS.map(([id, label]) => h("li", { key: id }, h(Link, { to: `/admin/${id}` }, label))))
    ),
    h(PANELS[tab])
  );
}
