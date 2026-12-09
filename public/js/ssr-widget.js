// Віджет стану вже відрендерено сервером (React SSR) прямо в HTML.
// Кнопка «Оновити» запитує в API свіжий HTML-фрагмент і підміняє його без перезавантаження.
(function () {
  "use strict";

  const container = document.getElementById("ssr-widget-root");
  const button = document.querySelector("[data-widget-refresh]");
  if (!container || !button) return;

  button.addEventListener("click", async () => {
    button.disabled = true;
    container.setAttribute("aria-busy", "true");
    try {
      const res = await fetch("/api/ssr-widget", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      container.innerHTML = data.html || "";
      document.documentElement.dataset.theme = data.theme || document.documentElement.dataset.theme;
    } catch (err) {
      console.error("Не вдалося оновити SSR-віджет:", err);
    } finally {
      button.disabled = false;
      container.setAttribute("aria-busy", "false");
    }
  });
})();
