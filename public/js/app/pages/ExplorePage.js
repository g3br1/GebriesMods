// #/explore — віджет пошуку модів у зовнішньому сервісі Modrinth (ЛР4).
//
// • AJAX (fetch) до зовнішнього сервера https://api.modrinth.com, відповідь у JSON;
// • блокування інтерфейсу: поки триває запит, елементи керування вимкнені, показано лоадер,
//   а прапорець busyRef не дає запустити паралельний запит;
// • обробка помилок: таймаут (8 с), відсутність мережі/CORS, 4xx/429/5xx, некоректний JSON;
// • запити залежать від дій користувача (пошуковий рядок, сортування, завантажувач);
// • "стрімінг": порції по 20 результатів автоматично підвантажуються при прокрутці вниз,
//   а в пам'яті та DOM тримається не більше 3 порцій — зайві вивантажуються і
//   довантажуються знову при прокрутці назад.
import { h, fmtCompact, fmtDate, useDebounced, useEffect, useLayoutEffect, useReducer, useRef, useState } from "../core.js";
import { PageHead, Spinner, ErrorBox, Empty } from "../components/ui.js";

const API_URL = "https://api.modrinth.com/v2/search";
const PAGE_SIZE = 20;
const MAX_PAGES_IN_MEMORY = 3;
const TIMEOUT_MS = 8000;

const SORTS = [
  ["relevance", "За релевантністю"],
  ["downloads", "За завантаженнями"],
  ["follows", "За підписниками"],
  ["newest", "Нові"],
  ["updated", "Оновлені"],
];

const LOADERS = [
  ["", "Будь-який завантажувач"],
  ["fabric", "Fabric"],
  ["forge", "Forge"],
  ["neoforge", "NeoForge"],
  ["quilt", "Quilt"],
];

// ---------- Запит до зовнішнього API ----------
class ExternalApiError extends Error {}

function anySignal(signals) {
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) controller.abort();
    else s.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}

async function searchModrinth({ query, sort, loader, offset }, signal) {
  const facets = [["project_type:mod"]];
  if (loader) facets.push([`categories:${loader}`]);
  const params = new URLSearchParams({
    query,
    index: sort,
    limit: String(PAGE_SIZE),
    offset: String(offset),
    facets: JSON.stringify(facets),
  });

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch(`${API_URL}?${params}`, {
        signal: anySignal([signal, timeout.signal]),
        headers: { Accept: "application/json" },
      });
    } catch (err) {
      if (timeout.signal.aborted && !signal.aborted) {
        throw new ExternalApiError(`Modrinth не відповів за ${TIMEOUT_MS / 1000} с. Спробуйте ще раз.`);
      }
      if (err.name === "AbortError") throw err;
      throw new ExternalApiError(
        navigator.onLine
          ? "Не вдалося з'єднатися з api.modrinth.com (мережа, фаєрвол або CORS)."
          : "Немає підключення до Інтернету."
      );
    }

    if (res.status === 429) throw new ExternalApiError("Забагато запитів до Modrinth. Зачекайте хвилину.");
    if (res.status >= 400 && res.status < 500) throw new ExternalApiError(`Сервер відхилив запит (код ${res.status}): некоректні параметри.`);
    if (!res.ok) throw new ExternalApiError(`Сервер Modrinth тимчасово недоступний (код ${res.status}).`);

    let data;
    try {
      data = await res.json();
    } catch {
      throw new ExternalApiError("Сервер повернув відповідь не у форматі JSON.");
    }
    if (!Array.isArray(data?.hits) || typeof data.total_hits !== "number") {
      throw new ExternalApiError("Відповідь сервера має неочікувану структуру.");
    }
    return { offset, hits: data.hits, total: data.total_hits };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Стан віджета (useReducer) ----------
const initialState = { status: "idle", pages: [], total: 0, error: null, pageError: null, busy: null };

function reducer(state, action) {
  switch (action.type) {
    case "search/start":
      return { ...initialState, status: "loading", busy: "search" };
    case "search/success":
      return { ...initialState, status: "ready", pages: [action.page], total: action.page.total };
    case "search/error":
      return { ...initialState, status: "error", error: action.error };
    case "page/start":
      return { ...state, busy: action.direction, pageError: null };
    case "page/success": {
      const pages =
        action.direction === "next" ? [...state.pages, action.page] : [action.page, ...state.pages];
      // Вивантаження: тримаємо лише MAX_PAGES_IN_MEMORY порцій, найдальшу від користувача викидаємо.
      const trimmed =
        pages.length <= MAX_PAGES_IN_MEMORY
          ? pages
          : action.direction === "next"
          ? pages.slice(pages.length - MAX_PAGES_IN_MEMORY)
          : pages.slice(0, MAX_PAGES_IN_MEMORY);
      return { ...state, pages: trimmed, total: action.page.total, busy: null };
    }
    case "page/error":
      return { ...state, busy: null, pageError: { direction: action.direction, error: action.error } };
    default:
      return state;
  }
}

// ---------- Компоненти ----------
function ProjectCard({ hit }) {
  return h(
    "article",
    { className: "rinth-card" },
    hit.icon_url
      ? h("img", { className: "rinth-card__icon", src: hit.icon_url, alt: "", width: 64, height: 64, loading: "lazy" })
      : h("div", { className: "rinth-card__icon", "aria-hidden": "true" }),
    h(
      "div",
      null,
      h(
        "h3",
        null,
        h("a", { href: `https://modrinth.com/mod/${hit.slug}`, target: "_blank", rel: "noopener noreferrer" }, hit.title)
      ),
      h("p", null, hit.description),
      h(
        "ul",
        { className: "tag-list", style: { margin: "8px 0 0" } },
        h("li", { className: "tag" }, `@${hit.author}`),
        (hit.categories || []).slice(0, 3).map((c) => h("li", { className: "tag", key: c }, c))
      )
    ),
    h(
      "div",
      { className: "rinth-card__stats" },
      h("div", null, `⬇ ${fmtCompact(hit.downloads)}`),
      h("div", null, `♥ ${fmtCompact(hit.follows)}`),
      h("div", null, fmtDate(hit.date_modified))
    )
  );
}

export default function ExplorePage() {
  const [text, setText] = useState("");
  const [sort, setSort] = useState("relevance");
  const [loader, setLoader] = useState("");
  const query = useDebounced(text.trim(), 500);

  const [state, dispatch] = useReducer(reducer, initialState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const paramsRef = useRef({ query, sort, loader });
  const busyRef = useRef(false); // синхронний замок проти паралельних запитів
  const searchCtrlRef = useRef(null);
  const boxRef = useRef(null);
  const topRef = useRef(null);
  const bottomRef = useRef(null);
  const anchorRef = useRef(null);

  const tooLong = query.length > 100;

  function runSearch() {
    searchCtrlRef.current?.abort(); // попередній запит скасовуємо — одночасно йде лише один
    const controller = new AbortController();
    searchCtrlRef.current = controller;
    busyRef.current = true;
    dispatch({ type: "search/start" });
    if (boxRef.current) boxRef.current.scrollTop = 0;

    searchModrinth({ ...paramsRef.current, offset: 0 }, controller.signal)
      .then((page) => dispatch({ type: "search/success", page }))
      .catch((error) => error.name !== "AbortError" && dispatch({ type: "search/error", error }))
      .finally(() => {
        if (searchCtrlRef.current === controller) busyRef.current = false;
      });
    return controller;
  }

  // Новий пошук при зміні параметрів (рядок — із затримкою після введення).
  useEffect(() => {
    if (tooLong) return undefined;
    paramsRef.current = { query, sort, loader };
    const controller = runSearch();
    return () => controller.abort();
  }, [query, sort, loader, tooLong]);

  // Запам'ятати видимий елемент, щоб після додавання/вивантаження порції прокрутка не "стрибала".
  function captureAnchor() {
    const box = boxRef.current;
    if (!box) return;
    const boxTop = box.getBoundingClientRect().top;
    for (const node of box.querySelectorAll("[data-key]")) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom > boxTop) {
        anchorRef.current = { key: node.dataset.key, top: rect.top };
        return;
      }
    }
  }

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const box = boxRef.current;
    if (!anchor || !box) return;
    anchorRef.current = null;
    const node = box.querySelector(`[data-key="${CSS.escape(anchor.key)}"]`);
    if (node) box.scrollTop += node.getBoundingClientRect().top - anchor.top;
  }, [state.pages]);

  async function loadPage(direction) {
    const s = stateRef.current;
    if (busyRef.current || s.status !== "ready" || !s.pages.length) return;
    const first = s.pages[0];
    const last = s.pages[s.pages.length - 1];
    const offset = direction === "next" ? last.offset + PAGE_SIZE : first.offset - PAGE_SIZE;
    if (offset < 0 || offset >= s.total) return;

    busyRef.current = true;
    dispatch({ type: "page/start", direction });
    const controller = new AbortController();
    searchCtrlRef.current = controller;
    try {
      const page = await searchModrinth({ ...paramsRef.current, offset }, controller.signal);
      captureAnchor();
      dispatch({ type: "page/success", direction, page });
    } catch (error) {
      if (error.name !== "AbortError") dispatch({ type: "page/error", direction, error });
    } finally {
      if (searchCtrlRef.current === controller) busyRef.current = false;
    }
  }
  const loadPageRef = useRef(loadPage);
  loadPageRef.current = loadPage;

  // Спостерігач за "маячками" зверху і знизу списку — автоматичне підвантаження при прокрутці.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || state.status !== "ready") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) loadPageRef.current(entry.target === topRef.current ? "prev" : "next");
        }
      },
      { root: box, rootMargin: "200px 0px" }
    );
    if (topRef.current) observer.observe(topRef.current);
    if (bottomRef.current) observer.observe(bottomRef.current);
    return () => observer.disconnect();
  }, [state.status, state.pages]);

  const busy = state.busy !== null;
  const first = state.pages[0];
  const last = state.pages[state.pages.length - 1];
  const shownFrom = first ? first.offset + 1 : 0;
  const shownTo = last ? last.offset + last.hits.length : 0;
  const canPrev = first && first.offset > 0;
  const canNext = last && shownTo < state.total;

  const sentinel = (direction, ref, can) =>
    h(
      "li",
      { className: "stream-sentinel", ref, "aria-hidden": !can },
      state.busy === direction
        ? h(Spinner, { label: direction === "next" ? "Підвантажуємо далі…" : "Повертаємо попередні…" })
        : state.pageError?.direction === direction
        ? h(ErrorBox, { error: state.pageError.error, onRetry: () => loadPage(direction) })
        : can
        ? direction === "prev"
          ? "↑ Прокрутіть вгору, щоб повернути попередні результати"
          : "↓ Прокрутіть далі"
        : direction === "next" && state.pages.length
        ? "Це всі результати"
        : null
    );

  return h(
    "section",
    { "aria-labelledby": "explore-title" },
    h(PageHead, { title: h("span", { id: "explore-title" }, "Пошук модів на Modrinth") }),
    h(
      "p",
      { className: "lead" },
      "Дані завантажуються напряму з відкритого API ",
      h("a", { href: "https://modrinth.com", target: "_blank", rel: "noopener noreferrer" }, "modrinth.com"),
      " — найбільшого відкритого каталогу модів Minecraft."
    ),
    h(
      "form",
      { className: "toolbar toolbar--3", role: "search", onSubmit: (e) => e.preventDefault(), "aria-busy": busy },
      h("label", { className: "visually-hidden", htmlFor: "rinth-q" }, "Пошуковий запит"),
      h("input", {
        id: "rinth-q",
        type: "search",
        value: text,
        maxLength: 120,
        placeholder: "Наприклад: sodium, minimap, shaders",
        "aria-invalid": tooLong,
        onChange: (e) => setText(e.target.value),
      }),
      h("label", { className: "visually-hidden", htmlFor: "rinth-sort" }, "Сортування"),
      h(
        "select",
        { id: "rinth-sort", value: sort, disabled: busy, onChange: (e) => setSort(e.target.value) },
        SORTS.map(([v, l]) => h("option", { key: v, value: v }, l))
      ),
      h("label", { className: "visually-hidden", htmlFor: "rinth-loader" }, "Завантажувач"),
      h(
        "select",
        { id: "rinth-loader", value: loader, disabled: busy, onChange: (e) => setLoader(e.target.value) },
        LOADERS.map(([v, l]) => h("option", { key: v, value: v }, l))
      )
    ),
    tooLong ? h(ErrorBox, { error: new Error("Запит задовгий — максимум 100 символів.") }) : null,
    state.status === "loading" ? h(Spinner, { label: "Шукаємо на Modrinth…" }) : null,
    state.status === "error"
      ? h(ErrorBox, { error: state.error, onRetry: runSearch })
      : null,
    state.status === "ready" && !state.total ? h(Empty, null, "Нічого не знайдено. Спробуйте інший запит.") : null,
    state.status === "ready" && state.total
      ? h(
          "div",
          null,
          h(
            "div",
            { className: "stream-meta", "aria-live": "polite" },
            h("span", null, `Показано ${shownFrom}–${shownTo} з ${state.total.toLocaleString("uk-UA")}`),
            h("span", null, `У пам'яті порцій: ${state.pages.length} / ${MAX_PAGES_IN_MEMORY}`)
          ),
          h(
            "div",
            { className: "stream-box", ref: boxRef, tabIndex: 0, "aria-label": "Результати пошуку, прокручувана область" },
            h(
              "ul",
              { className: "stream-list" },
              sentinel("prev", topRef, canPrev),
              state.pages.flatMap((page) =>
                page.hits.map((hit) =>
                  h("li", { key: `${page.offset}-${hit.project_id}`, "data-key": `${page.offset}-${hit.project_id}` }, h(ProjectCard, { hit }))
                )
              ),
              sentinel("next", bottomRef, canNext)
            )
          )
        )
      : null
  );
}
