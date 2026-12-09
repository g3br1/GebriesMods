// Сторінка входу / реєстрації (ЛР3 + ЛР5).
//
// Події, на які реагує скрипт:
//   1) blur   на полі логіна      — перевірка формату логіна/email;
//   2) submit на формі            — вхід або реєстрація без перезавантаження сторінки;
//   3) click  на вкладках режиму  — ДИНАМІЧНА ЗАМІНА обробників submit і blur
//                                   (removeEventListener / addEventListener), без if/switch;
//   4) input  на паролі           — індикатор складності; change на чекбоксі — показ пароля.
//
// Якщо сервер недоступний (наприклад, сторінку відкрито як файл), вхід перевіряється
// за демо-даними, заданими прямо в скрипті.
(function () {
  "use strict";

  const DEMO_USER = "gebrie";
  const DEMO_PASS = "modvault123";

  const form = document.getElementById("auth-form");
  if (!form) return;

  const el = {
    heading: document.getElementById("auth-heading"),
    loginLabel: document.getElementById("login-label"),
    login: document.getElementById("login-input"),
    loginHint: document.getElementById("login-hint"),
    emailField: document.getElementById("email-field"),
    email: document.getElementById("email-input"),
    password: document.getElementById("password-input"),
    strength: document.getElementById("password-strength"),
    showPassword: document.getElementById("show-password"),
    roleField: document.getElementById("role-field"),
    role: document.getElementById("role-select"),
    submit: document.getElementById("auth-submit-btn"),
    message: document.getElementById("auth-message"),
    session: document.getElementById("session-panel"),
    tabs: document.querySelectorAll("[data-mode]"),
  };

  // ---------- Повідомлення ----------
  function showMessage(text, type = "error") {
    el.message.textContent = text;
    el.message.className = `form-message is-${type}`;
  }

  function setFieldError(text) {
    el.loginHint.textContent = text;
    el.loginHint.classList.toggle("is-error", Boolean(text));
    el.login.setAttribute("aria-invalid", text ? "true" : "false");
  }

  // ---------- Валідатори для події blur (свій для кожного режиму) ----------
  function validateLoginOrEmail() {
    const value = el.login.value.trim();
    const error =
      (value.length === 0 && "Поле не може бути порожнім.") ||
      (value.length < 3 && "Мінімум 3 символи.") ||
      (/\s/.test(value) && "Логін не повинен містити пробілів.") ||
      "";
    setFieldError(error);
    return !error;
  }

  function validateUsername() {
    const value = el.login.value.trim();
    const error =
      (value.length < 3 && "Логін має містити щонайменше 3 символи.") ||
      (value.length > 32 && "Логін — не більше 32 символів.") ||
      (/\s/.test(value) && "Логін не повинен містити пробілів.") ||
      (value.includes("@") && "Для логіна не використовуйте @ — email вводиться окремо.") ||
      (!/^[\p{L}\d_.-]+$/u.test(value) && "Дозволені лише літери, цифри та символи _ . -") ||
      "";
    setFieldError(error);
    return !error;
  }

  // ---------- Обробники submit (свій для кожного режиму) ----------
  async function postJson(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || "Сталася помилка."), { fromServer: true });
    return data;
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    if (!validateLoginOrEmail()) return;
    const login = el.login.value.trim();
    const password = el.password.value;
    if (!password) return showMessage("Введіть пароль.");

    setBusy(true);
    try {
      const data = await postJson("/api/auth/login", { login, password });
      el.password.value = "";
      showMessage(`Вхід виконано: ${data.user.username}. Перенаправляємо…`, "success");
      setTimeout(() => window.location.assign(nextUrl()), 900);
    } catch (err) {
      if (err.fromServer) return showMessage(err.message);
      // Сервер недоступний — демонстраційна перевірка з даними з тіла скрипта (ЛР3).
      const ok = login === DEMO_USER && password === DEMO_PASS;
      showMessage(
        ok ? `Сервер недоступний. Демо-вхід успішний: ${login}.` : "Сервер недоступний, а демо-дані не збігаються.",
        ok ? "success" : "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();
    if (!validateUsername()) return;
    const email = el.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showMessage("Введіть коректний email.");
    if (el.password.value.length < 6) return showMessage("Пароль має містити щонайменше 6 символів.");

    setBusy(true);
    try {
      const data = await postJson("/api/auth/register", {
        username: el.login.value.trim(),
        email,
        password: el.password.value,
        role: el.role.value,
      });
      el.password.value = "";
      showMessage(`Акаунт «${data.user.username}» створено. Ласкаво просимо!`, "success");
      setTimeout(() => window.location.assign(nextUrl()), 1100);
    } catch (err) {
      showMessage(err.fromServer ? err.message : "Помилка з'єднання із сервером.");
    } finally {
      setBusy(false);
    }
  }

  function setBusy(busy) {
    el.submit.disabled = busy;
    form.setAttribute("aria-busy", String(busy));
  }

  // Після входу повертаємо користувача туди, звідки він прийшов (?next=...)
  function nextUrl() {
    const next = new URLSearchParams(location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "index.html";
  }

  // ---------- Режими форми та динамічна заміна обробників ----------
  const MODES = {
    login: {
      heading: "Вхід до акаунту",
      label: "Логін або email",
      placeholder: "Введіть логін або email",
      button: "Увійти",
      autocomplete: "current-password",
      onSubmit: handleLoginSubmit,
      onBlur: validateLoginOrEmail,
      extraFields: false,
    },
    register: {
      heading: "Реєстрація акаунту",
      label: "Логін",
      placeholder: "3–32 символи, без пробілів",
      button: "Зареєструватися",
      autocomplete: "new-password",
      onSubmit: handleRegisterSubmit,
      onBlur: validateUsername,
      extraFields: true,
    },
  };

  let active = MODES.login;

  function setMode(event) {
    const next = MODES[event.currentTarget.dataset.mode];

    // Знімаємо обробники попереднього режиму і вішаємо нові — логіка обирається подіями, а не умовами.
    form.removeEventListener("submit", active.onSubmit);
    el.login.removeEventListener("blur", active.onBlur);
    form.addEventListener("submit", next.onSubmit);
    el.login.addEventListener("blur", next.onBlur);
    active = next;

    el.heading.textContent = next.heading;
    el.loginLabel.textContent = next.label;
    el.login.placeholder = next.placeholder;
    el.submit.textContent = next.button;
    el.password.autocomplete = next.autocomplete;
    el.emailField.hidden = !next.extraFields;
    el.roleField.hidden = !next.extraFields;
    el.strength.hidden = !next.extraFields;
    el.email.required = next.extraFields;
    el.tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab === event.currentTarget)));
    showMessage("", "info");
    setFieldError("");
  }

  // ---------- Додаткові дрібні події ----------
  function updateStrength() {
    const v = el.password.value;
    const score = [v.length >= 6, v.length >= 10, /[A-ZА-ЯІЇЄҐ]/.test(v) && /[a-zа-яіїєґ]/.test(v), /\d/.test(v), /[^\w\s]/.test(v)]
      .filter(Boolean).length;
    const colors = ["var(--red)", "var(--red)", "var(--accent)", "var(--accent)", "var(--green)", "var(--green)"];
    el.strength.style.setProperty("--strength", `${(score / 5) * 100}%`);
    el.strength.style.setProperty("--strength-color", colors[score]);
  }

  async function renderSession() {
    const user = await window.ModVault?.getSession?.();
    if (!user) return;
    const esc = window.ModVault.escapeHtml;
    el.session.innerHTML = `<p>Ви вже увійшли як <strong>${esc(user.username)}</strong> (${esc(
      window.ModVault.roleLabel(user.role)
    )}). <a href="index.html">На головну →</a></p>`;
  }

  el.tabs.forEach((tab) => tab.addEventListener("click", setMode));
  form.addEventListener("submit", active.onSubmit);
  el.login.addEventListener("blur", active.onBlur);
  el.login.addEventListener("input", () => setFieldError(""));
  el.password.addEventListener("input", updateStrength);
  el.showPassword.addEventListener("change", () => {
    el.password.type = el.showPassword.checked ? "text" : "password";
  });

  if (location.hash === "#register") document.getElementById("mode-register-btn").click();
  renderSession();
})();
