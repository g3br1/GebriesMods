// Мінімальний роутер на React (ЛР6): маршрути в hash-частині адреси (#/mods?game=...).
// Hash-роутинг не потребує налаштувань сервера: будь-яке оновлення сторінки повертає той самий app.html.
import { h, createContext, useContext, useEffect, useState } from "./core.js";

function parseHash() {
  const raw = decodeURI(location.hash.replace(/^#/, "")) || "/";
  const [path, qs = ""] = raw.split("?");
  return { path: path || "/", query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function buildHref(path, query = {}) {
  const qs = new URLSearchParams(
    Object.entries(query).filter(([, v]) => v !== "" && v !== undefined && v !== null)
  ).toString();
  return `#${path}${qs ? `?${qs}` : ""}`;
}

export function navigate(path, query, { replace = false } = {}) {
  const href = buildHref(path, query);
  if (replace) {
    history.replaceState(null, "", href);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    location.hash = href;
  }
}

/** "/admin/:tab" + "/admin/users" → { tab: "users" }; null, якщо не збігається. */
export function matchPath(pattern, path) {
  const p = pattern.split("/").filter(Boolean);
  const s = path.split("/").filter(Boolean);
  if (p.length !== s.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(":")) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}

const LocationContext = createContext(parseHash());
export const useLocation = () => useContext(LocationContext);

export function HashRouter({ children }) {
  const [location, setLocation] = useState(parseHash);
  useEffect(() => {
    const onChange = () => {
      const next = parseHash();
      setLocation((prev) => {
        if (prev.path === next.path && JSON.stringify(prev.query) === JSON.stringify(next.query)) return prev; // нічого не змінилось
        if (prev.path !== next.path) window.scrollTo({ top: 0 }); // лише при зміні сторінки, не фільтрів
        return next;
      });
    };
    window.addEventListener("hashchange", onChange);
    // React запускає ефекти дочірніх компонентів раніше за батьківські. Тому <Redirect>
    // (дочірній) міг уже змінити адресу ДО того, як ми підписалися на hashchange, —
    // і сторінка лишалася порожньою до перезавантаження. Звіряємося з адресою одразу.
    onChange();
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return h(LocationContext.Provider, { value: location, children });
}

function Redirect({ to, query }) {
  useEffect(() => navigate(to, query, { replace: true }), [to]);
  return null;
}

/** Рендерить перший маршрут, що збігся. routes: [{ path, component, redirect }] */
export function Routes({ routes, fallback }) {
  const { path, query } = useLocation();
  for (const route of routes) {
    const params = matchPath(route.path, path);
    if (params) {
      if (route.redirect) return h(Redirect, { to: route.redirect, query });
      return h(route.component, { params, query, key: route.path });
    }
  }
  return h(fallback, { path });
}

/** Посилання з автоматичним aria-current для активного маршруту. */
export function Link({ to, query, exact = false, className, children, ...rest }) {
  const { path } = useLocation();
  const target = to.split("?")[0];
  const active = exact ? path === target : path === target || path.startsWith(`${target}/`);
  return h(
    "a",
    { href: buildHref(to, query), className, "aria-current": active ? "page" : undefined, ...rest },
    children
  );
}
