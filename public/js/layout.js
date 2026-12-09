// Спільна логіка для всіх сторінок: активний пункт меню, мобільне меню,
// перемикач теми (cookie "theme", яку читає сервер) і блок сесії в шапці.
(function () {
  "use strict";

  // ---------- Сесія: один запит на сторінку, результат доступний іншим скриптам ----------
  const sessionPromise = fetch("/api/auth/me", { credentials: "same-origin" })
    .then((res) => (res.ok ? res.json() : { authenticated: false, user: null }))
    .then((data) => (data.authenticated ? data.user : null))
    .catch(() => null);

  window.ModVault = {
    getSession: () => sessionPromise,
    escapeHtml: (str) =>
      String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]),
    roleLabel: (role) => ({ user: "гравець", modder: "автор", admin: "адмін" })[role] || role,
  };

  // ---------- Активний пункт меню ----------
  function markActiveNav() {
    const page = location.pathname.split("/").pop() || "index.html";
    const hash = location.hash.split("?")[0];
    document.querySelectorAll(".nav-list a").forEach((link) => {
      const url = new URL(link.getAttribute("href"), location.href);
      const linkPage = url.pathname.split("/").pop() || "index.html";
      const linkHash = url.hash.split("?")[0];
      const active = linkPage === page && (!linkHash || hash.startsWith(linkHash));
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  // ---------- Мобільне меню ----------
  function initNavToggle() {
    const toggle = document.querySelector(".nav-toggle");
    const nav = document.getElementById("site-nav");
    if (!toggle || !nav) return;
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  // ---------- Тема: світла → темна → автоматично (за часом доби) ----------
  const THEME_LABELS = { light: "світла", dark: "темна", auto: "автоматична (за часом)" };

  function readThemeCookie() {
    const match = document.cookie.match(/(?:^|;\s*)theme=(light|dark)/);
    return match ? match[1] : "auto";
  }

  function applyTheme(mode, { keepServerTheme = false } = {}) {
    const hour = new Date().getHours();
    const effective = mode === "auto" ? (hour >= 20 || hour < 6 ? "dark" : "light") : mode;
    if (!keepServerTheme) document.documentElement.dataset.theme = effective;
    if (mode === "auto") {
      document.cookie = "theme=; path=/; max-age=0; samesite=lax";
    } else {
      document.cookie = `theme=${mode}; path=/; max-age=31536000; samesite=lax`;
    }
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.title = `Тема: ${THEME_LABELS[mode]}. Натисніть, щоб змінити`;
      btn.setAttribute("aria-label", btn.title);
    });
  }

  function initThemeToggle() {
    let mode = readThemeCookie();
    // Якщо тему вже виставив сервер (SSR) — не перебиваємо її; інакше (сторінку відкрито без сервера) рахуємо самі.
    applyTheme(mode, { keepServerTheme: Boolean(document.documentElement.dataset.theme) });
    const order = ["light", "dark", "auto"];
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) =>
      btn.addEventListener("click", () => {
        mode = order[(order.indexOf(mode) + 1) % order.length];
        applyTheme(mode);
      })
    );
  }

  // ---------- Блок користувача в шапці ----------
  async function initSessionNav() {
    const authLink = document.querySelector("[data-session-nav]");
    const user = await sessionPromise;
    if (!authLink || !user) return;

    const wrapper = document.createElement("span");
    wrapper.className = "session-nav-active";

    const chip = document.createElement("span");
    chip.className = "user-chip";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = user.username.charAt(0);
    const name = document.createElement("span");
    name.textContent = user.username;
    const role = document.createElement("span");
    role.className = `role-badge role-badge--${user.role}`;
    role.textContent = window.ModVault.roleLabel(user.role);
    chip.append(avatar, name, role);

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "btn btn--ghost btn--small";
    logoutBtn.textContent = "Вийти";
    logoutBtn.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } finally {
        window.location.reload();
      }
    });

    wrapper.append(chip, logoutBtn);
    authLink.replaceWith(wrapper);

    // Адміністратор бачить додатковий пункт меню.
    if (user.role === "admin") {
      const list = document.querySelector(".nav-list");
      if (list && !list.querySelector('a[href="app.html#/admin"]')) {
        const li = document.createElement("li");
        li.innerHTML = '<a href="app.html#/admin">Адмін-панель</a>';
        list.append(li);
        markActiveNav();
      }
    }
  }

  function ensureForumLink() {
    const list = document.querySelector(".nav-list");
    if (!list || list.querySelector('a[href^="forum.html"]')) return;
    const li = document.createElement("li");
    li.innerHTML = '<a href="forum.html">Форум</a>';
    const after = list.querySelector('a[href="app.html#/explore"]')?.closest("li");
    if (after) after.after(li);
    else list.append(li);
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureForumLink();
    markActiveNav();
    initNavToggle();
    initThemeToggle();
    initSessionNav();
  });
  window.addEventListener("hashchange", markActiveNav);
})();
