// Точка входу React-застосунку (app.html).
import { h, ReactDOM, SessionContext, useEffect, useSession, useState } from "./core.js";
import { HashRouter, Routes, Link } from "./router.js";
import ModsPage from "./pages/ModsPage.js";
import ExplorePage from "./pages/ExplorePage.js";
import UploadPage from "./pages/UploadPage.js";
import AdminPage from "./pages/AdminPage.js";

const ROUTES = [
  { path: "/", redirect: "/mods" },
  { path: "/mods", component: ModsPage },
  { path: "/explore", component: ExplorePage },
  { path: "/upload", component: UploadPage },
  { path: "/admin", redirect: "/admin/overview" },
  { path: "/admin/:tab", component: AdminPage },
];

const TITLES = { mods: "Моди", explore: "Modrinth", upload: "Завантажити мод", admin: "Адмін-панель" };

function NotFound({ path }) {
  return h(
    "section",
    { className: "panel empty-state" },
    h("h1", null, "404"),
    h("p", null, `Сторінки «${path}» немає.`),
    h("a", { className: "btn btn--primary", href: "#/mods" }, "До каталогу")
  );
}

function AppNav() {
  const { user } = useSession();
  return h(
    "nav",
    { "aria-label": "Розділи каталогу" },
    h(
      "ul",
      { className: "subnav", style: { marginTop: "24px" } },
      h("li", null, h(Link, { to: "/mods" }, "Каталог GebrieMods")),
      h("li", null, h(Link, { to: "/explore" }, "Пошук на Modrinth")),
      h("li", null, h(Link, { to: "/upload" }, "Завантажити мод")),
      user?.role === "admin" ? h("li", null, h(Link, { to: "/admin" }, "Адмін-панель")) : null
    )
  );
}

function DocumentTitle() {
  useEffect(() => {
    const update = () => {
      const section = location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];
      document.title = `${TITLES[section] || "Моди"} — GebrieMods`;
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return null;
}

function App() {
  const [session, setSession] = useState({ user: null, ready: false });

  useEffect(() => {
    window.ModVault.getSession().then((user) => setSession({ user, ready: true }));
  }, []);

  return h(
    SessionContext.Provider,
    { value: session },
    h(
      HashRouter,
      null,
      h(DocumentTitle),
      h(AppNav),
      h(Routes, { routes: ROUTES, fallback: NotFound })
    )
  );
}

// Пошук із форми на головній приходить як app.html?q=... — переносимо його в hash-маршрут.
const initialQ = new URLSearchParams(location.search).get("q");
if (initialQ !== null) {
  history.replaceState(null, "", `app.html#/mods?q=${encodeURIComponent(initialQ)}`);
} else if (!location.hash) {
  history.replaceState(null, "", "app.html#/mods");
}

ReactDOM.createRoot(document.getElementById("app-root")).render(h(App));
