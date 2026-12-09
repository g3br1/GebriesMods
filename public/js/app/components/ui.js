// Дрібні спільні компоненти інтерфейсу.
import { h, fmtCompact, fmtNumber } from "../core.js";

export function Spinner({ label = "Завантаження…" }) {
  return h("div", { className: "loader-block", role: "status" }, h("span", { className: "spinner", "aria-hidden": "true" }), label);
}

export function SkeletonGrid({ count = 3 }) {
  return h(
    "div",
    { className: "mod-grid", "aria-hidden": "true" },
    Array.from({ length: count }, (_, i) => h("div", { className: "skeleton", key: i }))
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return h(
    "div",
    { className: "alert", role: "alert" },
    h("span", null, error.message || String(error)),
    onRetry ? h("button", { type: "button", className: "btn btn--small btn--ghost", onClick: onRetry }, "Спробувати ще") : null
  );
}

export function Empty({ children }) {
  return h("p", { className: "empty-state" }, children);
}

export function PageHead({ title, children }) {
  return h("div", { className: "app-head" }, h("h1", null, title), children || null);
}

/** Клієнтська версія картки мода (та сама розмітка, що й у серверного компонента). */
export function ModCard({ mod }) {
  return h(
    "article",
    { className: "mod-card" },
    h("span", { className: "mod-badge" }, mod.latestVersion ? `v${mod.latestVersion}` : "новий"),
    h("img", { className: "mod-card__media", src: mod.cover, alt: `Обкладинка мода ${mod.title}`, width: 320, height: 180, loading: "lazy" }),
    h(
      "div",
      { className: "mod-card__body" },
      h("p", { className: "mod-card__meta" }, `${mod.gameTitle} · ${mod.category}`),
      h("h3", { className: "mod-card__title" }, h("a", { href: `mod-details.html?id=${mod.id}` }, mod.title)),
      h("p", { className: "mod-card__summary" }, mod.summary),
      h(
        "ul",
        { className: "mod-card__stats", "aria-label": "Статистика мода" },
        h("li", { title: `Завантажень: ${fmtNumber(mod.downloads)}` }, `⬇ ${fmtCompact(mod.downloads)}`),
        h("li", { title: "Схвалення" }, `♥ ${fmtNumber(mod.endorsements)}`),
        h("li", null, `@${mod.author}`)
      )
    )
  );
}
