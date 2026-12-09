// #/mods — каталог модів сайту. Фільтри зберігаються в адресі (#/mods?game=...&sort=...),
// тому сторінку з фільтрами можна оновити або надіслати посиланням.
import { h, api, useApi, useDebounced, useEffect, useState } from "../core.js";
import { navigate } from "../router.js";
import { ModCard, ErrorBox, Empty, PageHead, SkeletonGrid, Spinner } from "../components/ui.js";

const SORTS = [
  ["downloads", "Найпопулярніші"],
  ["endorsements", "Найбільше схвалень"],
  ["updated", "Нещодавно оновлені"],
  ["new", "Нові"],
];

export default function ModsPage({ query }) {
  const filters = {
    q: query.q || "",
    game: query.game || "",
    category: query.category || "",
    sort: query.sort || "downloads",
  };
  const setFilter = (key, value) => navigate("/mods", { ...filters, [key]: value }, { replace: true });

  // Поле пошуку — локальний стан, в адресу потрапляє із затримкою.
  const [search, setSearch] = useState(filters.q);
  const debouncedSearch = useDebounced(search, 400);
  useEffect(() => {
    if (debouncedSearch !== filters.q) setFilter("q", debouncedSearch);
  }, [debouncedSearch]);

  const meta = useApi("/api/games");
  const games = meta.data?.items || [];
  const categories = meta.data?.categories || [];

  // Результати: перша порція при зміні фільтрів, далі — «Показати ще».
  const [state, setState] = useState({ items: [], page: 0, totalPages: 1, total: 0, loading: true, error: null });
  const filterKey = JSON.stringify(filters);

  async function load(page, signal) {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const params = new URLSearchParams({ ...filters, page, limit: 6 });
      const data = await api(`/api/mods?${params}`, { signal });
      setState((s) => ({
        items: page === 1 ? data.items : [...s.items, ...data.items],
        page: data.page,
        totalPages: data.totalPages,
        total: data.total,
        loading: false,
        error: null,
      }));
    } catch (error) {
      if (error.name !== "AbortError") setState((s) => ({ ...s, loading: false, error }));
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    load(1, controller.signal);
    return () => controller.abort();
  }, [filterKey]);

  const hasMore = state.page < state.totalPages;

  return h(
    "section",
    { "aria-labelledby": "mods-title" },
    h(PageHead, { title: h("span", { id: "mods-title" }, "Каталог модів") },
      h("a", { className: "btn btn--primary", href: "#/upload" }, "＋ Завантажити мод")),
    h(
      "form",
      { className: "toolbar", role: "search", onSubmit: (e) => e.preventDefault() },
      h("label", { className: "visually-hidden", htmlFor: "mods-q" }, "Пошук"),
      h("input", { id: "mods-q", type: "search", placeholder: "Пошук за назвою, описом чи автором", value: search, onChange: (e) => setSearch(e.target.value) }),
      h("label", { className: "visually-hidden", htmlFor: "mods-game" }, "Гра"),
      h(
        "select",
        { id: "mods-game", value: filters.game, onChange: (e) => setFilter("game", e.target.value) },
        h("option", { value: "" }, "Усі ігри"),
        games.map((g) => h("option", { key: g.id, value: g.id }, g.title))
      ),
      h("label", { className: "visually-hidden", htmlFor: "mods-category" }, "Категорія"),
      h(
        "select",
        { id: "mods-category", value: filters.category, onChange: (e) => setFilter("category", e.target.value) },
        h("option", { value: "" }, "Усі категорії"),
        categories.map((c) => h("option", { key: c, value: c }, c))
      ),
      h("label", { className: "visually-hidden", htmlFor: "mods-sort" }, "Сортування"),
      h(
        "select",
        { id: "mods-sort", value: filters.sort, onChange: (e) => setFilter("sort", e.target.value) },
        SORTS.map(([value, label]) => h("option", { key: value, value }, label))
      )
    ),
    !state.loading || state.items.length
      ? h("p", { className: "result-info", "aria-live": "polite" }, `Знайдено модів: ${state.total}`)
      : null,
    h(ErrorBox, { error: state.error, onRetry: () => load(state.page + 1 || 1) }),
    state.loading && !state.items.length
      ? h(SkeletonGrid, { count: 3 })
      : state.items.length
      ? h("div", { className: "mod-grid" }, state.items.map((mod) => h(ModCard, { key: mod.id, mod })))
      : !state.error && h(Empty, null, "За цими фільтрами нічого не знайдено."),
    hasMore || (state.loading && state.items.length)
      ? h(
          "div",
          { className: "load-more" },
          state.loading
            ? h(Spinner, { label: "Підвантажуємо…" })
            : h("button", { type: "button", className: "btn btn--ghost", onClick: () => load(state.page + 1) }, "Показати ще")
        )
      : null
  );
}
