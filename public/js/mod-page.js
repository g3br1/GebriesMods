// Сторінка мода: коментарі (порціями з сервера), схвалення, звіт про помилку.
(function () {
  "use strict";

  const main = document.getElementById("main");
  const modId = Number(main?.dataset.modId);
  const esc = (s) => window.ModVault.escapeHtml(s);

  const el = {
    box: document.getElementById("comments-box"),
    notice: document.getElementById("comment-auth-notice"),
    form: document.getElementById("comment-form"),
    text: document.getElementById("comment-text"),
    chars: document.getElementById("comment-chars"),
    submit: document.getElementById("comment-submit-btn"),
    status: document.getElementById("comment-status"),
    list: document.getElementById("comments-list"),
    total: document.getElementById("comments-total"),
    prev: document.getElementById("prev-page"),
    next: document.getElementById("next-page"),
    pageInfo: document.getElementById("page-info"),
    bugForm: document.getElementById("bug-form"),
    bugMessage: document.getElementById("bug-message"),
  };

  // Мод не знайдено (сервер віддав 404) — ховаємо блоки, що до нього прив'язані.
  if (!Number.isInteger(modId) || modId <= 0) {
    el.box?.closest(".mod-layout")?.setAttribute("hidden", "");
    return;
  }

  let currentUser = null;
  let page = 1;
  let totalPages = 1;

  const dateFmt = new Intl.DateTimeFormat("uk-UA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

  function setStatus(target, text, type = "success") {
    target.textContent = text;
    target.className = `form-message is-${type}`;
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Помилка ${res.status}`), { status: res.status });
    return data;
  }

  // ---------- Коментарі ----------
  function updateAuthUI() {
    const enabled = Boolean(currentUser);
    el.text.disabled = !enabled;
    el.submit.disabled = !enabled;
    el.notice.innerHTML = enabled
      ? `<p class="hint">Ви коментуєте як <strong>${esc(currentUser.username)}</strong>.</p>`
      : `<p class="alert alert--info">Залишати коментарі можуть лише авторизовані користувачі.
         <a class="btn btn--small btn--primary" href="auth.html?next=${encodeURIComponent(location.pathname + location.search)}">Увійти</a></p>`;
    el.text.placeholder = enabled ? "Поділіться враженнями або питанням..." : "Увійдіть, щоб залишити коментар";
  }

  function renderComment(c) {
    const edited = c.updatedAt ? ` · <em>ред.</em>` : "";
    const actions = c.canEdit
      ? `<div class="comment__actions">
           <button type="button" class="btn btn--ghost btn--small" data-action="edit" data-id="${c.id}">Редагувати</button>
           <button type="button" class="btn btn--danger btn--small" data-action="delete" data-id="${c.id}">Видалити</button>
         </div>`
      : "";
    return `
      <li class="comment" data-comment-id="${c.id}">
        <span class="avatar" aria-hidden="true">${esc(c.author.charAt(0))}</span>
        <div>
          <div class="comment__head">
            <strong>${esc(c.author)}</strong>
            <time class="comment__date" datetime="${esc(c.createdAt)}">${dateFmt.format(new Date(c.createdAt))}${edited}</time>
          </div>
          <p class="comment__text">${esc(c.text)}</p>
          ${actions}
        </div>
      </li>`;
  }

  async function loadComments(targetPage = 1) {
    el.list.setAttribute("aria-busy", "true");
    try {
      // Номер сторінки передається на сервер GET-параметром.
      const data = await api(`/api/mods/${modId}/comments?page=${targetPage}&limit=5`);
      page = data.page;
      totalPages = data.totalPages;
      el.list.innerHTML = data.items.length
        ? data.items.map(renderComment).join("")
        : '<li class="empty-state">Коментарів ще немає — будьте першим!</li>';
      el.total.textContent = data.total ? `(${data.total})` : "";
      el.pageInfo.textContent = `Сторінка ${data.page} з ${data.totalPages}`;
      el.prev.disabled = page <= 1;
      el.next.disabled = page >= totalPages;
    } catch (err) {
      el.list.innerHTML = `<li class="alert">Не вдалося завантажити коментарі: ${esc(err.message)}</li>`;
    } finally {
      el.list.setAttribute("aria-busy", "false");
    }
  }

  function startInlineEdit(li, id) {
    const textEl = li.querySelector(".comment__text");
    const actions = li.querySelector(".comment__actions");
    const original = textEl.textContent;
    const editor = document.createElement("form");
    editor.className = "comment__edit";
    editor.innerHTML = `
      <label class="visually-hidden" for="edit-${id}">Новий текст</label>
      <textarea id="edit-${id}" rows="3" maxlength="500" required></textarea>
      <div class="comment__actions">
        <button type="submit" class="btn btn--primary btn--small">Зберегти</button>
        <button type="button" class="btn btn--ghost btn--small" data-cancel>Скасувати</button>
      </div>`;
    const area = editor.querySelector("textarea");
    area.value = original;
    textEl.replaceWith(editor);
    actions.hidden = true;
    area.focus();

    editor.querySelector("[data-cancel]").addEventListener("click", () => {
      editor.replaceWith(textEl);
      actions.hidden = false;
    });
    editor.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = area.value.trim();
      if (!text) return setStatus(el.status, "Текст коментаря не може бути порожнім.", "error");
      try {
        await api(`/api/comments/${id}`, { method: "PATCH", body: JSON.stringify({ text }) });
        setStatus(el.status, "Коментар оновлено.");
        await loadComments(page);
      } catch (err) {
        setStatus(el.status, err.message, "error");
      }
    });
  }

  el.list.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    const li = btn.closest("li");

    if (btn.dataset.action === "edit") return startInlineEdit(li, id);

    if (btn.dataset.action === "delete") {
      if (!window.confirm("Видалити цей коментар?")) return;
      try {
        await api(`/api/comments/${id}`, { method: "DELETE" });
        setStatus(el.status, "Коментар видалено.");
        await loadComments(page);
      } catch (err) {
        setStatus(el.status, err.message, "error");
      }
    }
  });

  el.text.addEventListener("input", () => {
    el.chars.textContent = `${el.text.value.length} / 500`;
  });

  el.form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = el.text.value.trim();
    if (!text) return;
    el.submit.disabled = true;
    try {
      await api(`/api/mods/${modId}/comments`, { method: "POST", body: JSON.stringify({ text }) });
      el.text.value = "";
      el.chars.textContent = "0 / 500";
      setStatus(el.status, "Коментар додано.");
      await loadComments(1);
    } catch (err) {
      setStatus(el.status, err.message, "error");
      if (err.status === 401) {
        currentUser = null;
        updateAuthUI();
      }
    } finally {
      el.submit.disabled = !currentUser;
    }
  });

  el.prev.addEventListener("click", () => page > 1 && loadComments(page - 1));
  el.next.addEventListener("click", () => page < totalPages && loadComments(page + 1));

  // ---------- Схвалення мода ----------
  document.querySelectorAll("[data-endorse]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const data = await api(`/api/mods/${modId}/endorse`, { method: "POST" });
        btn.classList.toggle("is-active", data.endorsedByMe);
        btn.setAttribute("aria-pressed", String(data.endorsedByMe));
        btn.textContent = data.endorsedByMe ? "♥ Схвалено" : "♡ Схвалити";
        const counter = document.querySelector("[data-endorsements]");
        if (counter) counter.textContent = new Intl.NumberFormat("uk-UA").format(data.endorsements);
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
      }
    })
  );

  // ---------- Звіт про помилку ----------
  el.bugForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(el.bugForm));
    if (String(payload.description || "").trim().length < 10) {
      document.getElementById("bug-description").setAttribute("aria-invalid", "true");
      return setStatus(el.bugMessage, "Опишіть помилку детальніше (щонайменше 10 символів).", "error");
    }
    document.getElementById("bug-description").removeAttribute("aria-invalid");
    try {
      await api(`/api/mods/${modId}/reports`, { method: "POST", body: JSON.stringify(payload) });
      el.bugForm.reset();
      if (currentUser) el.bugForm.reporter.value = currentUser.username;
      setStatus(el.bugMessage, "Дякуємо! Звіт передано адміністратору.");
    } catch (err) {
      setStatus(el.bugMessage, err.message, "error");
    }
  });

  // ---------- Керування модом (автор / адміністратор) ----------
  // Кнопки й форми рендерить сервер лише тим, хто має права; сервер перевіряє права ще раз.
  const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const manageMsg = document.getElementById("manage-message");
  const FLASH_KEY = "modvault-flash";

  function report(text, type = "error") {
    if (manageMsg) setStatus(manageMsg, text, type);
    else if (type === "error") alert(text);
  }

  // Повідомлення, яке треба показати після перезавантаження сторінки
  function reloadWith(text) {
    try {
      sessionStorage.setItem(FLASH_KEY, text);
    } catch {
      /* сховище недоступне — просто перезавантажуємо */
    }
    location.reload();
  }

  function showFlash() {
    try {
      const text = sessionStorage.getItem(FLASH_KEY);
      if (!text) return;
      sessionStorage.removeItem(FLASH_KEY);
      report(text, "success");
      manageMsg?.scrollIntoView({ block: "center" });
    } catch {
      /* ігноруємо */
    }
  }

  function checkImage(file) {
    if (!IMAGE_TYPES.includes(file.type)) return `«${file.name}»: підтримуються лише PNG, JPG, WEBP або GIF.`;
    if (file.size > MAX_IMAGE_BYTES) return `«${file.name}» більший за 5 МБ.`;
    return null;
  }

  // Зображення надсилається сирими байтами — так само, як архів мода.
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

  function lockForm(form, locked) {
    form.querySelectorAll("button, input").forEach((el) => (el.disabled = locked));
  }

  // Обкладинка
  document.getElementById("cover-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const file = form.querySelector("#cover-input").files[0];
    if (!file) return report("Оберіть зображення для обкладинки.");
    const problem = checkImage(file);
    if (problem) return report(problem);
    lockForm(form, true);
    report("Завантажуємо обкладинку…", "success");
    try {
      await uploadImage(`/api/mods/${modId}/cover`, file);
      reloadWith("Обкладинку оновлено.");
    } catch (err) {
      report(err.message);
      lockForm(form, false);
    }
  });

  // Галерея: кілька файлів по черзі
  document.getElementById("gallery-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const files = [...form.querySelector("#gallery-input").files];
    const alt = form.querySelector("#gallery-alt").value.trim();
    if (!files.length) return report("Оберіть одне або кілька зображень.");
    const problem = files.map(checkImage).find(Boolean);
    if (problem) return report(problem);

    lockForm(form, true);
    let added = 0;
    for (const [i, file] of files.entries()) {
      report(`Завантажуємо ${i + 1} з ${files.length}…`, "success");
      const caption = alt && files.length > 1 ? `${alt} (${i + 1})` : alt;
      try {
        await uploadImage(`/api/mods/${modId}/gallery?alt=${encodeURIComponent(caption)}`, file);
        added++;
      } catch (err) {
        report(`Додано ${added} з ${files.length}. Помилка: ${err.message}`);
        lockForm(form, false);
        if (added) setTimeout(() => location.reload(), 2500); // показати вже додані
        return;
      }
    }
    reloadWith(added === 1 ? "Скріншот додано в галерею." : `Додано скріншотів: ${added}.`);
  });

  // Видалення: версії, скріншота, обкладинки, усього мода — одним делегованим обробником
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-delete-file], [data-delete-image], [data-reset-cover], [data-delete-mod]");
    if (!btn) return;

    const actions = {
      deleteFile: {
        when: btn.dataset.deleteFile,
        confirm: `Видалити версію ${btn.dataset.version}? Файл буде видалено з сервера.`,
        run: () => api(`/api/mods/${modId}/files/${btn.dataset.deleteFile}`, { method: "DELETE" }),
        done: () => reloadWith(`Версію ${btn.dataset.version} видалено.`),
      },
      deleteImage: {
        when: btn.dataset.deleteImage,
        confirm: "Видалити цей скріншот?",
        run: () => api(`/api/mods/${modId}/gallery/${btn.dataset.deleteImage}`, { method: "DELETE" }),
        done: () => reloadWith("Скріншот видалено."),
      },
      resetCover: {
        when: btn.dataset.resetCover,
        confirm: "Повернути стандартну обкладинку гри?",
        run: () => api(`/api/mods/${modId}/cover`, { method: "DELETE" }),
        done: () => reloadWith("Обкладинку скинуто."),
      },
      deleteMod: {
        when: btn.dataset.deleteMod,
        confirm: `Видалити мод «${btn.dataset.title}» повністю? Усі версії, зображення та коментарі буде втрачено. Цю дію не можна скасувати.`,
        run: () => api(`/api/mods/${modId}`, { method: "DELETE" }),
        done: () => location.assign("app.html#/mods"),
      },
    };
    const action = Object.values(actions).find((a) => a.when !== undefined);
    if (!action || !window.confirm(action.confirm)) return;

    btn.disabled = true;
    try {
      await action.run();
      action.done();
    } catch (err) {
      report(err.message);
      btn.disabled = false;
    }
  });

  // ---------- Старт ----------
  (async () => {
    currentUser = await window.ModVault.getSession();
    updateAuthUI();
    if (currentUser && el.bugForm) {
      el.bugForm.reporter.value = currentUser.username;
      el.bugForm.reporter.readOnly = true;
    }
    loadComments(1);
    showFlash();
  })();
})();
