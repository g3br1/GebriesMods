// /api/auth/* — реєстрація, вхід, вихід, поточна сесія.
import { Router } from "express";
import bcrypt from "bcryptjs";
import { readCollection, updateCollection, nextId } from "../lib/store.js";
import { HttpError, wrap, toSessionUser } from "../lib/http.js";

const router = Router();

const USERNAME_RE = /^[\p{L}\d_.-]{3,32}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get("/me", (req, res) => {
  const user = req.session?.user || null;
  res.json({ authenticated: Boolean(user), user });
});

router.post(
  "/register",
  wrap(async (req, res) => {
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    // Роль admin зареєструвати самостійно неможливо — лише user або modder.
    const role = req.body.role === "modder" ? "modder" : "user";

    if (!USERNAME_RE.test(username)) {
      throw new HttpError(400, "Логін: 3–32 символи (літери, цифри, _ . -), без пробілів.");
    }
    if (!EMAIL_RE.test(email)) throw new HttpError(400, "Введіть коректний email.");
    if (password.length < 6) throw new HttpError(400, "Пароль має містити щонайменше 6 символів.");

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await updateCollection("users", (users) => {
      if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        throw new HttpError(409, "Користувач із таким логіном уже існує.");
      }
      if (users.some((u) => (u.email || "").toLowerCase() === email)) {
        throw new HttpError(409, "Користувач із таким email уже існує.");
      }
      const newUser = {
        id: nextId(users),
        username,
        email,
        role,
        passwordHash,
        blocked: false,
        createdAt: new Date().toISOString(),
      };
      users.push(newUser);
      return newUser;
    });

    req.session.user = toSessionUser(user);
    res.status(201).json({ authenticated: true, user: req.session.user });
  })
);

router.post(
  "/login",
  wrap(async (req, res) => {
    const login = String(req.body.login || req.body.username || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!login || !password) throw new HttpError(400, "Введіть логін/email і пароль.");

    const users = await readCollection("users");
    const user = users.find(
      (u) => u.username.toLowerCase() === login || (u.email || "").toLowerCase() === login
    );

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new HttpError(401, "Невірний логін/email або пароль.");
    }
    if (user.blocked) throw new HttpError(403, "Акаунт заблоковано адміністратором.");

    // Нова сесія після входу — захист від фіксації сесії.
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: "Не вдалося створити сесію." });
      req.session.user = toSessionUser(user);
      res.json({ authenticated: true, user: req.session.user });
    });
  })
);

router.post("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Не вдалося завершити сесію." });
    res.clearCookie("gebriemods.sid");
    res.json({ authenticated: false, user: null });
  });
});

export default router;
