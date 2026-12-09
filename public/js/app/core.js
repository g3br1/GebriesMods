// Спільне ядро React-застосунку: доступ до React, HTTP-клієнт, форматування, спільні хуки.
// React підключено як UMD-скрипт (глобальні window.React / window.ReactDOM), тому без збирача і без JSX.
if (!window.React || !window.ReactDOM) {
  document.getElementById("app-root").innerHTML =
    '<p class="alert">Не вдалося завантажити React. Запустіть сайт через сервер (npm start) і виконайте npm install.</p>';
  throw new Error("React UMD не завантажено");
}

export const React = window.React;
export const ReactDOM = window.ReactDOM;
export const h = React.createElement;
export const {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} = React;

// ---------- HTTP ----------
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Запит до власного API сайту. Кидає ApiError з повідомленням сервера. */
export async function api(url, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      signal,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiError("Сервер ModVault недоступний. Перевірте, чи запущено npm start.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Помилка ${res.status}`, res.status);
  return data;
}

/** Надсилає файл (зображення) сирими байтами — так сервер приймає обкладинки й скріншоти. */
export async function apiUpload(url, file) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
      body: file,
    });
  } catch {
    throw new ApiError("З'єднання з сервером перервано.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Помилка ${res.status}`, res.status);
  return data;
}

/** Перевірка зображення перед завантаженням: тип і розмір. Повертає текст помилки або null. */
export function checkImageFile(file, maxMb = 5) {
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
    return `«${file.name}»: підтримуються лише PNG, JPG, WEBP або GIF.`;
  }
  if (file.size > maxMb * 1024 * 1024) return `«${file.name}» більший за ${maxMb} МБ.`;
  return null;
}

/** Хук: завантажує дані з API при зміні url. */
export function useApi(url) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(url) });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api(url, { signal: controller.signal })
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ data: null, error, loading: false });
      });
    return () => controller.abort();
  }, [url, nonce]);

  return { ...state, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

// ---------- Сесія ----------
export const SessionContext = createContext({ user: null, ready: false });
export const useSession = () => useContext(SessionContext);

// ---------- Форматування ----------
const numberFmt = new Intl.NumberFormat("uk-UA");
const compactFmt = new Intl.NumberFormat("uk-UA", { notation: "compact", maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("uk-UA", { day: "2-digit", month: "short", year: "numeric" });

export const fmtNumber = (n) => numberFmt.format(n || 0);
export const fmtCompact = (n) => compactFmt.format(n || 0);
export const fmtDate = (iso) => (iso ? dateFmt.format(new Date(iso)) : "—");
export function fmtSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

/** Відкладене значення: оновлюється, лише коли користувач перестав друкувати. */
export function useDebounced(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
