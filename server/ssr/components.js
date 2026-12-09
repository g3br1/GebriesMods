// React-компоненти, які рендеряться НА СЕРВЕРІ (renderToString) і вставляються в HTML-сторінки.
// JSX не використовуємо, щоб серверу не потрібен був збирач — лише React.createElement.
import React from "react";
import { formatDate, formatNumber, formatSize } from "./format.js";

const h = React.createElement;

const ROLE_LABELS = { user: "користувач", modder: "автор модів", admin: "адміністратор" };

// ---------- Віджет стану сервера (головна + сторінка мода) ----------

export function StatusWidget({ hour, theme, themeSource, stats, latestComment, user }) {
  const isDark = theme === "dark";
  return h(
    "section",
    { className: "status-widget", "aria-labelledby": "status-widget-title", "data-theme-preview": theme },
    h(
      "div",
      { className: "status-widget__head" },
      h("h2", { id: "status-widget-title", className: "status-widget__title" }, "Стан ModVault"),
      h(
        "p",
        { className: "status-widget__theme" },
        `${String(hour).padStart(2, "0")}:00 на сервері · ${isDark ? "нічна" : "денна"} тема `,
        h("small", null, themeSource === "cookie" ? "(обрано вручну)" : "(автоматично за часом)")
      )
    ),
    h(
      "dl",
      { className: "status-widget__grid" },
      [
        ["Модів", stats.mods],
        ["Завантажень", stats.downloads],
        ["Коментарів", stats.comments],
        ["Авторів", stats.authors],
      ].map(([label, value]) =>
        h(
          "div",
          { className: "stat", key: label },
          h("dt", { className: "stat__label" }, label),
          h("dd", { className: "stat__value" }, formatNumber(value))
        )
      )
    ),
    user
      ? h(
          "p",
          { className: "status-widget__user" },
          "Ви увійшли як ",
          h("strong", null, user.username),
          ` (${ROLE_LABELS[user.role] || user.role})`
        )
      : h("p", { className: "status-widget__user" }, "Ви переглядаєте сайт як гість."),
    latestComment
      ? h(
          "blockquote",
          { className: "status-widget__quote" },
          h("p", null, latestComment.text),
          h("footer", null, `— ${latestComment.author}, до «${latestComment.modTitle}»`)
        )
      : null
  );
}

// ---------- Картка мода ----------

export function ModCard({ mod }) {
  return h(
    "article",
    { className: "mod-card" },
    h("span", { className: "mod-badge" }, mod.latestVersion ? `v${mod.latestVersion}` : "новий"),
    h("img", {
      className: "mod-card__media",
      src: mod.cover,
      alt: `Обкладинка мода ${mod.title}`,
      width: 320,
      height: 180,
      loading: "lazy",
    }),
    h(
      "div",
      { className: "mod-card__body" },
      h("p", { className: "mod-card__meta" }, `${mod.gameTitle} · ${mod.category}`),
      h("h3", { className: "mod-card__title" }, h("a", { href: `mod-details.html?id=${mod.id}` }, mod.title)),
      h("p", { className: "mod-card__summary" }, mod.summary),
      h(
        "ul",
        { className: "mod-card__stats", "aria-label": "Статистика мода" },
        h("li", { title: "Завантаження" }, `⬇ ${formatNumber(mod.downloads)}`),
        h("li", { title: "Схвалення" }, `♥ ${formatNumber(mod.endorsements)}`),
        h("li", { title: "Автор" }, `@${mod.author}`)
      )
    )
  );
}

export function PopularMods({ mods }) {
  if (!mods.length) {
    return h("p", { className: "empty-state" }, "Модів поки немає — станьте першим автором!");
  }
  return h(
    "div",
    { className: "mod-grid" },
    mods.map((mod) => h(ModCard, { mod, key: mod.id }))
  );
}

// ---------- Каталог ігор (games.html) ----------

const modsWord = (n) => {
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return "мод";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "моди";
  return "модів";
};

export function GameCard({ game }) {
  return h(
    "article",
    { className: "mod-card" },
    h("span", { className: "mod-badge" }, game.genre),
    h("img", { className: "mod-card__media", src: game.cover, alt: `Обкладинка гри ${game.title}`, width: 320, height: 180, loading: "lazy" }),
    h(
      "div",
      { className: "mod-card__body" },
      h("p", { className: "mod-card__meta" }, `Версія ${game.gameVersion} · ${game.loader}`),
      h("h2", { className: "mod-card__title" }, h("a", { href: `app.html#/mods?game=${game.id}` }, game.title)),
      h("p", { className: "mod-card__summary" }, game.description || "Опис гри ще не додано."),
      h(
        "ul",
        { className: "mod-card__stats", "aria-label": "Статистика гри" },
        h("li", null, `${formatNumber(game.modCount)} ${modsWord(game.modCount)}`),
        h("li", null, "Переглянути →")
      )
    )
  );
}

export function GamesGrid({ games }) {
  if (!games.length) return h("p", { className: "empty-state" }, "Ігор поки немає.");
  return h("div", { className: "mod-grid mod-grid--wide" }, games.map((game) => h(GameCard, { game, key: game.id })));
}

/** Рядки таблиці порівняння ігор (сама таблиця з заголовками — у games.html). */
export function GamesTableRows({ games }) {
  return h(
    React.Fragment,
    null,
    games.map((g) =>
      h(
        "tr",
        { key: g.id },
        h("th", { scope: "row" }, h("a", { href: `app.html#/mods?game=${g.id}` }, g.title)),
        h("td", null, g.genre),
        h("td", null, g.gameVersion),
        h("td", null, g.loader),
        h("td", null, formatNumber(g.modCount))
      )
    )
  );
}

/** Кнопка для адміністратора над списком ігор. */
export function GamesAdminBar() {
  return h(
    "p",
    { className: "admin-bar" },
    h("a", { className: "btn btn--primary btn--small", href: "app.html#/admin/games" }, "＋ Додати гру"),
    h("span", { className: "hint" }, "Ви бачите це як адміністратор.")
  );
}

// ---------- Сторінка мода ----------
// Сторінка складається з трьох серверних блоків: шапка, основний вміст і бічна панель файлів.
// Між ними в HTML-шаблоні стоять статичні блоки коментарів і звіту про помилку.

export function ModHero({ mod, user }) {
  const latest = mod.files[0];
  return h(
    "section",
    { className: "mod-hero", "aria-labelledby": "mod-title" },
    h("img", { className: "mod-hero__cover", src: mod.cover, alt: `Обкладинка мода ${mod.title}`, width: 480, height: 270 }),
    h(
      "div",
      { className: "mod-hero__info" },
      h(
        "nav",
        { className: "breadcrumbs", "aria-label": "Хлібні крихти" },
        h("a", { href: "index.html" }, "Головна"),
        h("a", { href: `app.html#/mods?game=${mod.gameId}` }, mod.gameTitle),
        h("span", { "aria-current": "page" }, mod.title)
      ),
      h("h1", { id: "mod-title" }, mod.title),
      h("p", { className: "mod-hero__summary" }, mod.summary),
      h(
        "ul",
        { className: "tag-list", "aria-label": "Мітки" },
        h("li", { className: "tag" }, mod.gameTitle),
        h("li", { className: "tag" }, mod.category),
        latest ? h("li", { className: "tag tag--accent" }, `v${latest.version}`) : null
      ),
      h(
        "dl",
        { className: "mod-hero__stats" },
        h("div", null, h("dt", null, "Завантажень"), h("dd", null, formatNumber(mod.downloads))),
        h("div", null, h("dt", null, "Схвалень"), h("dd", { "data-endorsements": true }, formatNumber(mod.endorsements))),
        h("div", null, h("dt", null, "Автор"), h("dd", null, `@${mod.author}`)),
        h("div", null, h("dt", null, "Оновлено"), h("dd", null, formatDate(mod.updatedAt)))
      ),
      h(
        "div",
        { className: "mod-hero__actions" },
        latest
          ? h("a", { className: "btn btn--primary", href: latest.downloadUrl, download: true }, `Завантажити v${latest.version}`)
          : h("span", { className: "btn btn--disabled", "aria-disabled": "true" }, "Файлів ще немає"),
        h(
          "button",
          {
            type: "button",
            className: `btn btn--ghost endorse-btn${mod.endorsedByMe ? " is-active" : ""}`,
            "data-endorse": mod.id,
            "aria-pressed": mod.endorsedByMe ? "true" : "false",
            disabled: !user,
            title: user ? "Схвалити мод" : "Увійдіть, щоб схвалити",
          },
          mod.endorsedByMe ? "♥ Схвалено" : "♡ Схвалити"
        ),
        mod.canManage
          ? h("a", { className: "btn btn--ghost", href: `app.html#/upload?mod=${mod.id}` }, "＋ Нова версія")
          : null
      )
    )
  );
}

export function ModDetails({ mod }) {
  const paragraphs = String(mod.description || mod.summary).split(/\n{2,}/).filter(Boolean);
  return h(
    React.Fragment,
    null,
    h(
      "section",
      { className: "panel", "aria-labelledby": "about-title" },
      h("h2", { id: "about-title" }, "Опис"),
      paragraphs.map((p, i) => h("p", { key: i }, p))
    ),
    mod.features.length
      ? h(
          "section",
          { className: "panel", "aria-labelledby": "features-title" },
          h("h2", { id: "features-title" }, "Основні можливості"),
          h("ul", { className: "feature-list" }, mod.features.map((f, i) => h("li", { key: i }, f)))
        )
      : null,
    mod.installSteps.length
      ? h(
          "section",
          { className: "panel", "aria-labelledby": "install-title" },
          h("h2", { id: "install-title" }, "Інструкція зі встановлення"),
          h("ol", { className: "install-steps" }, mod.installSteps.map((s, i) => h("li", { key: i }, s)))
        )
      : null,
    mod.previews.length
      ? h(
          "section",
          { className: "panel", "aria-labelledby": "gallery-title" },
          h("h2", { id: "gallery-title" }, "Скріншоти"),
          h(
            "div",
            { className: "gallery" },
            mod.previews.map((p) =>
              h(
                "figure",
                { key: p.id ?? p.src },
                h("a", { href: p.src, target: "_blank", rel: "noopener" },
                  h("img", { src: p.src, alt: p.alt, width: 320, height: 180, loading: "lazy" })),
                h("figcaption", null, p.alt),
                mod.canManage
                  ? h("button", {
                      type: "button",
                      className: "gallery__delete",
                      "data-delete-image": p.id,
                      "aria-label": `Видалити скріншот «${p.alt}»`,
                      title: "Видалити скріншот",
                    }, "✕")
                  : null
              )
            )
          )
        )
      : null
  );
}

export function ModFiles({ mod }) {
  return h(
    "section",
    { className: "panel", "aria-labelledby": "files-title" },
    h("h2", { id: "files-title" }, "Файли та версії"),
    mod.files.length
      ? h(
          "div",
          { className: "table-wrap" },
          h(
            "table",
            { className: "versions-table" },
            h("caption", { className: "visually-hidden" }, `Доступні версії мода ${mod.title}`),
            h(
              "thead",
              null,
              h(
                "tr",
                null,
                ["Версія", "Гра", "Розмір"]
                  .map((t, i) => h("th", { key: i, scope: "col" }, t))
                  .concat(h("th", { key: "actions", scope: "col" }, h("span", { className: "visually-hidden" }, "Дії")))
              )
            ),
            h(
              "tbody",
              null,
              mod.files.map((f) =>
                h(
                  "tr",
                  { key: f.id },
                  // Статус («Актуальна» / «Архівна») — під номером версії, щоб таблиця вміщалася в бічну колонку
                  h(
                    "th",
                    { scope: "row" },
                    f.version,
                    h("span", { className: `status versions-table__status status--${f.status === "Актуальна" ? "ok" : "old"}` }, f.status)
                  ),
                  h("td", null, f.gameVersion),
                  h("td", null, formatSize(f.size)),
                  // Дії: завантажити (усім) і видалити (лише автору/адміністратору) — в одній клітинці
                  h(
                    "td",
                    { className: "versions-table__actions" },
                    h("a", { className: "icon-btn", href: f.downloadUrl, download: true, "aria-label": `Завантажити версію ${f.version}`, title: "Завантажити" }, "⬇"),
                    mod.canManage
                      ? h("button", {
                          type: "button",
                          className: "icon-btn icon-btn--danger",
                          "data-delete-file": f.id,
                          "data-version": f.version,
                          "aria-label": `Видалити версію ${f.version}`,
                          title: "Видалити версію",
                        }, "✕")
                      : null
                  )
                )
              )
            )
          )
        )
      : h("p", { className: "empty-state" }, "Автор ще не завантажив жодного файлу.")
  );
}

// Панель керування — бачать лише автор мода та адміністратори.
export function ModManage({ mod }) {
  const customCover = mod.hasCustomCover;
  return h(
    "section",
    { className: "panel manage-panel", "aria-labelledby": "manage-title" },
    h("h2", { id: "manage-title" }, "Керування модом"),
    h("p", { className: "hint" }, "Цей блок бачите лише ви — автор мода або адміністратор."),

    h(
      "form",
      { id: "cover-form", className: "manage-form" },
      h(
        "div",
        { className: "form-field" },
        h("label", { htmlFor: "cover-input" }, "Обкладинка"),
        h("input", { id: "cover-input", name: "cover", type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", "aria-describedby": "cover-hint" }),
        h("small", { className: "hint", id: "cover-hint" }, "PNG, JPG, WEBP або GIF до 5 МБ. Найкраще 16:9, від 1280×720.")
      ),
      h(
        "div",
        { className: "manage-form__actions" },
        h("button", { type: "submit", className: "btn btn--primary btn--small" }, "Замінити обкладинку"),
        customCover
          ? h("button", { type: "button", className: "btn btn--ghost btn--small", "data-reset-cover": true }, "Стандартна обкладинка")
          : null
      )
    ),

    h(
      "form",
      { id: "gallery-form", className: "manage-form" },
      h(
        "div",
        { className: "form-field" },
        h("label", { htmlFor: "gallery-input" }, "Скріншоти в галерею"),
        h("input", { id: "gallery-input", name: "images", type: "file", multiple: true, accept: "image/png,image/jpeg,image/webp,image/gif", "aria-describedby": "gallery-hint" }),
        h("small", { className: "hint", id: "gallery-hint" }, `Можна обрати кілька файлів. Зараз у галереї ${mod.previews.length} з 12.`)
      ),
      h(
        "div",
        { className: "form-field" },
        h("label", { htmlFor: "gallery-alt" }, "Підпис (необов'язково)"),
        h("input", { id: "gallery-alt", name: "alt", type: "text", maxLength: 120, placeholder: "Наприклад: нове меню інвентарю" })
      ),
      h(
        "div",
        { className: "manage-form__actions" },
        h("button", { type: "submit", className: "btn btn--primary btn--small", disabled: mod.previews.length >= 12 }, "Додати в галерею")
      )
    ),

    h("p", { id: "manage-message", className: "form-message", role: "status", "aria-live": "polite" }),

    h(
      "div",
      { className: "danger-zone" },
      h("h3", null, "Небезпечна зона"),
      h("p", null, "Окрему версію видаляйте кнопкою ✕ у таблиці файлів. Видалення мода прибере всі його файли, зображення та коментарі."),
      h("button", { type: "button", className: "btn btn--danger btn--block", "data-delete-mod": mod.id, "data-title": mod.title }, "Видалити мод повністю")
    )
  );
}

export function ModNotFound() {
  return h(
    "section",
    { className: "panel empty-state" },
    h("h1", null, "Мод не знайдено"),
    h("p", null, "Можливо, його видалено або посилання неправильне."),
    h("a", { className: "btn btn--primary", href: "app.html#/mods" }, "До каталогу модів")
  );
}
