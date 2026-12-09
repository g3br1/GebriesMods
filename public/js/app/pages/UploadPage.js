// #/upload — завантаження мода НА сайт (для ролей modder та admin).
// Метадані мода надсилаються JSON-ом (fetch), сам архів — через XMLHttpRequest,
// бо лише XHR дає подію upload.onprogress для індикатора прогресу.
import { h, api, useApi, useEffect, useState, fmtSize } from "../core.js";
import { useSession } from "../core.js";
import { PageHead, Spinner } from "../components/ui.js";

const MAX_MB = 50;
const ACCEPT = ".zip,.7z,.rar,.jar,.pak";

function uploadFile(modId, { file, version, gameVersion }, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const params = new URLSearchParams({ version, gameVersion });
    xhr.open("POST", `/api/mods/${modId}/files?${params}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.timeout = 5 * 60 * 1000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* порожня відповідь */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || `Помилка ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("З'єднання з сервером перервано."));
    xhr.ontimeout = () => reject(new Error("Завантаження триває занадто довго."));
    xhr.send(file);
  });
}

// Обкладинка та скріншоти: сирі байти зображення, тип перевіряє сервер за вмістом файлу.
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const IMAGE_ACCEPT = IMAGE_TYPES.join(",");
const MAX_IMAGE_MB = 5;
const MAX_SHOTS = 12;

async function uploadImage(url, file) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
      body: file,
    });
  } catch {
    throw new Error("З'єднання з сервером перервано.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Помилка ${res.status}`);
  return data;
}

function checkImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) return `«${file.name}»: лише PNG, JPG, WEBP або GIF.`;
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) return `«${file.name}» більший за ${MAX_IMAGE_MB} МБ.`;
  return null;
}

function Field({ id, label, hint, error, className = "", children }) {
  return h(
    "div",
    { className: `form-field ${className}` },
    h("label", { htmlFor: id }, label),
    children,
    error
      ? h("small", { className: "hint is-error", id: `${id}-hint`, role: "alert" }, error)
      : hint
      ? h("small", { className: "hint", id: `${id}-hint` }, hint)
      : null
  );
}

/** Перевірка форми. Повертає { поле: "повідомлення" } — порожній об'єкт, якщо все гаразд. */
function validate(form, file, isNew, { cover = null, shots = [] } = {}) {
  const errors = {};
  if (isNew) {
    if (form.title.trim().length < 3) errors.title = "Назва мода — щонайменше 3 символи.";
    if (!form.gameId) errors.gameId = "Оберіть гру.";
    const len = form.summary.trim().length;
    if (len < 10) errors.summary = `Короткий опис — щонайменше 10 символів (зараз ${len}).`;
  }
  if (!/^[\w.+-]{1,20}$/.test(form.version.trim())) errors.version = "Версія: лише літери, цифри та . + - (наприклад 1.0.0).";
  if (form.gameVersion.trim() && !/^[\w.+-]{1,20}$/.test(form.gameVersion.trim())) errors.gameVersion = "Некоректна версія гри (наприклад 1.21.4).";
  if (isNew && cover) {
    const problem = checkImage(cover);
    if (problem) errors.cover = problem;
  }
  if (isNew && shots.length) {
    if (shots.length > MAX_SHOTS) errors.shots = `Щонайбільше ${MAX_SHOTS} скріншотів.`;
    else {
      const problem = shots.map(checkImage).find(Boolean);
      if (problem) errors.shots = problem;
    }
  }
  if (!file) errors.file = "Оберіть архів мода.";
  else if (file.size > MAX_MB * 1024 * 1024) errors.file = `Файл більший за ${MAX_MB} МБ.`;
  return errors;
}

// Поле форми → id елемента (щоб поставити на нього курсор при помилці)
const FIELD_IDS = {
  title: "up-title",
  gameId: "up-game",
  summary: "up-summary",
  version: "up-version",
  gameVersion: "up-gameversion",
  file: "up-file",
  cover: "up-cover",
  shots: "up-shots",
};

export default function UploadPage({ query }) {
  const { user, ready } = useSession();
  const canUpload = user && (user.role === "modder" || user.role === "admin");

  const meta = useApi(canUpload ? "/api/games" : null);
  const games = meta.data?.items || [];
  const categories = meta.data?.categories || [];
  // Адміністратор може додати версію до будь-якого мода, автор — лише до своїх.
  const mine = useApi(canUpload ? `/api/mods?limit=30&sort=updated${user.role === "admin" ? "" : "&author=me"}` : null);
  const myMods = mine.data?.items || [];

  const [target, setTarget] = useState(query.mod || "new");
  const [form, setForm] = useState({
    title: "",
    gameId: "",
    category: "Геймплей",
    summary: "",
    description: "",
    features: "",
    installSteps: "",
    version: "1.0.0",
    gameVersion: "",
  });
  const [file, setFile] = useState(null);
  const [cover, setCover] = useState(null); // необов'язкова обкладинка
  const [shots, setShots] = useState([]); // необов'язкові скріншоти
  const [stage, setStage] = useState(""); // що саме зараз завантажується
  const [warning, setWarning] = useState(null); // мод опубліковано, але частина зображень не завантажилась
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (query.mod) setTarget(query.mod);
  }, [query.mod]);

  // Версія гри за замовчуванням — з довідника ігор.
  useEffect(() => {
    const gameId = target === "new" ? form.gameId : myMods.find((m) => String(m.id) === target)?.gameId;
    const game = games.find((g) => g.id === gameId);
    if (game) setForm((f) => ({ ...f, gameVersion: game.gameVersion }));
  }, [target, form.gameId, games.length, myMods.length]);

  const update = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setFieldErrors((errs) => (errs[key] ? { ...errs, [key]: undefined } : errs));
  };
  // Пропси для поля: підказка/помилка + червона рамка
  const errorProps = (key) => ({ "aria-invalid": fieldErrors[key] ? "true" : undefined, "aria-describedby": `${FIELD_IDS[key]}-hint` });

  if (!ready) return h(Spinner);
  if (!user) {
    return h(
      "section",
      { className: "panel empty-state" },
      h("h1", null, "Завантаження модів"),
      h("p", null, "Щоб публікувати моди, увійдіть в акаунт автора."),
      h("a", { className: "btn btn--primary", href: "auth.html?next=/app.html%23/upload" }, "Увійти")
    );
  }
  if (!canUpload) {
    return h(
      "section",
      { className: "panel empty-state" },
      h("h1", null, "Потрібна роль «Автор модів»"),
      h("p", null, "Ваш акаунт має роль гравця. Зареєструйте акаунт автора або попросіть адміністратора змінити роль.")
    );
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    setDone(null);
    setWarning(null);
    const errors = validate(form, file, target === "new", { cover, shots });
    setFieldErrors(errors);
    const firstInvalid = Object.keys(FIELD_IDS).find((key) => errors[key]);
    if (firstInvalid) {
      document.getElementById(FIELD_IDS[firstInvalid])?.focus();
      return;
    }

    setBusy(true);
    setStage("Створюємо мод…");
    const isNewMod = target === "new";
    let modId = isNewMod ? null : Number(target);
    try {
      if (!modId) {
        const created = await api("/api/mods", {
          method: "POST",
          body: {
            title: form.title,
            gameId: form.gameId,
            category: form.category,
            summary: form.summary,
            description: form.description,
            features: form.features,
            installSteps: form.installSteps,
          },
        });
        modId = created.mod.id;
        // Якщо далі впаде завантаження файлу — повторна спроба додасть файл до вже створеного мода.
        setTarget(String(modId));
        mine.reload();
      }
      setStage("Завантаження архіву…");
      setProgress(0);
      const result = await uploadFile(modId, { file, version: form.version.trim(), gameVersion: form.gameVersion.trim() }, setProgress);
      setProgress(null);
      let finalMod = result.mod;

      // Зображення — після архіву: їхня помилка не скасовує публікацію мода.
      const failed = [];
      if (isNewMod && cover) {
        setStage("Завантажуємо обкладинку…");
        try {
          finalMod = (await uploadImage(`/api/mods/${modId}/cover`, cover)).mod;
        } catch (err) {
          failed.push(`обкладинка: ${err.message}`);
        }
      }
      if (isNewMod) {
        for (const [i, shot] of shots.entries()) {
          setStage(`Скріншот ${i + 1} з ${shots.length}…`);
          try {
            finalMod = (await uploadImage(`/api/mods/${modId}/gallery`, shot)).mod;
          } catch (err) {
            failed.push(`${shot.name}: ${err.message}`);
          }
        }
      }
      if (failed.length) setWarning(`Не вдалося додати зображення (${failed.join("; ")}). Їх можна додати пізніше на сторінці мода.`);

      setDone(finalMod);
      setFile(null);
      setCover(null);
      setShots([]);
      e.target.querySelectorAll('input[type="file"]').forEach((input) => (input.value = ""));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setProgress(null);
      setStage("");
    }
  }

  const isNew = target === "new";

  return h(
    "section",
    { "aria-labelledby": "upload-title" },
    h(PageHead, { title: h("span", { id: "upload-title" }, "Завантажити мод") }),
    done
      ? h(
          "div",
          { className: "alert alert--info", role: "status" },
          h("span", null, `Готово! «${done.title}» v${done.latestVersion} опубліковано.`),
          h("a", { className: "btn btn--primary btn--small", href: `mod-details.html?id=${done.id}` }, "Відкрити сторінку мода")
        )
      : null,
    warning ? h("p", { className: "alert", role: "alert" }, warning) : null,
    h(
      "form",
      { className: "panel", onSubmit, noValidate: true, "aria-busy": busy },
      h(
        "fieldset",
        { disabled: busy, style: { border: 0, padding: 0, margin: 0 } },
        h("legend", { className: "visually-hidden" }, "Дані мода"),
        h(
          "div",
          { className: "form-grid" },
          h(
            Field,
            { id: "up-target", label: "Що завантажуємо", className: "span-2" },
            h(
              "select",
              { id: "up-target", value: target, onChange: (e) => { setTarget(e.target.value); setFieldErrors({}); setError(null); } },
              h("option", { value: "new" }, "Новий мод"),
              myMods.map((m) => h("option", { key: m.id, value: String(m.id) }, `Нова версія: ${m.title}`))
            )
          ),
          isNew &&
            h(Field, { id: "up-title", label: "Назва мода", error: fieldErrors.title },
              h("input", { id: "up-title", maxLength: 80, value: form.title, onChange: update("title"), ...errorProps("title") })),
          isNew &&
            h(Field, { id: "up-game", label: "Гра", error: fieldErrors.gameId },
              h(
                "select",
                { id: "up-game", value: form.gameId, onChange: update("gameId"), ...errorProps("gameId") },
                h("option", { value: "" }, "— оберіть гру —"),
                games.map((g) => h("option", { key: g.id, value: g.id }, g.title))
              )),
          isNew &&
            h(Field, { id: "up-category", label: "Категорія" },
              h("select", { id: "up-category", value: form.category, onChange: update("category") },
                categories.map((c) => h("option", { key: c, value: c }, c)))),
          isNew &&
            h(Field, { id: "up-summary", label: "Короткий опис", error: fieldErrors.summary, hint: `Показується в картці мода · ${form.summary.trim().length} / 160, мінімум 10` },
              h("input", { id: "up-summary", maxLength: 160, value: form.summary, onChange: update("summary"), placeholder: "Одне речення про те, що робить мод", ...errorProps("summary") })),
          isNew &&
            h(Field, { id: "up-description", label: "Повний опис", className: "span-2", hint: "Абзаци розділяйте порожнім рядком." },
              h("textarea", { id: "up-description", rows: 5, maxLength: 4000, value: form.description, onChange: update("description") })),
          isNew &&
            h(Field, { id: "up-features", label: "Можливості", hint: "Кожен пункт — з нового рядка." },
              h("textarea", { id: "up-features", rows: 4, value: form.features, onChange: update("features") })),
          isNew &&
            h(Field, { id: "up-install", label: "Кроки встановлення", hint: "Кожен крок — з нового рядка." },
              h("textarea", { id: "up-install", rows: 4, value: form.installSteps, onChange: update("installSteps") })),
          isNew &&
            h(Field, {
              id: "up-cover",
              label: "Обкладинка (необов'язково)",
              error: fieldErrors.cover,
              hint: cover ? `Обрано: ${cover.name} (${fmtSize(cover.size)})` : `PNG, JPG, WEBP або GIF до ${MAX_IMAGE_MB} МБ, краще 16:9. Без неї буде обкладинка гри.`,
            },
              h("input", {
                id: "up-cover",
                type: "file",
                accept: IMAGE_ACCEPT,
                onChange: (e) => {
                  setCover(e.target.files[0] || null);
                  setFieldErrors((errs) => ({ ...errs, cover: undefined }));
                },
                ...errorProps("cover"),
              })),
          isNew &&
            h(Field, {
              id: "up-shots",
              label: "Скріншоти (необов'язково)",
              error: fieldErrors.shots,
              hint: shots.length ? `Обрано: ${shots.length} з ${MAX_SHOTS}` : `Можна кілька файлів, до ${MAX_SHOTS}. Додати чи видалити — і пізніше, на сторінці мода.`,
            },
              h("input", {
                id: "up-shots",
                type: "file",
                multiple: true,
                accept: IMAGE_ACCEPT,
                onChange: (e) => {
                  setShots([...e.target.files]);
                  setFieldErrors((errs) => ({ ...errs, shots: undefined }));
                },
                ...errorProps("shots"),
              })),
          h(Field, { id: "up-version", label: "Версія мода", error: fieldErrors.version },
            h("input", { id: "up-version", value: form.version, onChange: update("version"), placeholder: "1.0.0", ...errorProps("version") })),
          h(Field, { id: "up-gameversion", label: "Версія гри", error: fieldErrors.gameVersion },
            h("input", { id: "up-gameversion", value: form.gameVersion, onChange: update("gameVersion"), placeholder: "1.21.4", ...errorProps("gameVersion") })),
          h(
            Field,
            { id: "up-file", label: "Архів мода", className: "span-2", error: fieldErrors.file, hint: `Формати ${ACCEPT.replaceAll(",", ", ")} · до ${MAX_MB} МБ${file ? ` · обрано: ${file.name} (${fmtSize(file.size)})` : ""}` },
            h("input", {
              id: "up-file",
              type: "file",
              accept: ACCEPT,
              onChange: (e) => {
                setFile(e.target.files[0] || null);
                setFieldErrors((errs) => ({ ...errs, file: undefined }));
              },
              ...errorProps("file"),
            })
          )
        ),
        progress !== null
          ? h(
              "div",
              { className: "progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": progress, "aria-label": "Прогрес завантаження" },
              h("div", { className: "progress__bar", style: { width: `${progress}%` } })
            )
          : null,
        h(
          "button",
          { type: "submit", className: "btn btn--primary", style: { marginTop: "20px" } },
          busy ? (progress !== null ? `${stage} ${progress}%` : stage) : isNew ? "Опублікувати мод" : "Додати версію"
        ),
        error ? h("p", { className: "form-message is-error", role: "alert" }, error.message) : null,
        Object.values(fieldErrors).some(Boolean)
          ? h("p", { className: "form-message is-error", role: "alert" }, "Виправте поля, позначені червоним.")
          : null
      )
    )
  );
}
