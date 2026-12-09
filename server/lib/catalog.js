// Довідники: ігри, категорії, ролі.
// Ігри зберігаються у server/data/games.json (їх додає адміністратор), а тут —
// лише початковий список для першого запуску і кеш у пам'яті для швидкого пошуку.
export const DEFAULT_GAMES = [
  {
    id: "sandbox-rpg",
    title: "Sandbox RPG",
    genre: "RPG",
    gameVersion: "1.21.4",
    loader: "Fabric / Forge",
    cover: "assets/img/game-1.svg",
    description: "Модифікації бойової системи, предметів, інтерфейсу та генерації світу.",
  },
  {
    id: "open-world-action",
    title: "Open World Action",
    genre: "Action",
    gameVersion: "2.3.0",
    loader: "Script Hook",
    cover: "assets/img/game-2.svg",
    description: "Текстурпаки, скрипти, місії та покращення продуктивності.",
  },
];

export const CATEGORIES = ["Геймплей", "Інтерфейс", "Графіка", "Оптимізація", "Інструменти", "Інше"];

export const ROLES = ["user", "modder", "admin"];

export const ROLE_LABELS = {
  user: "Користувач",
  modder: "Автор модів",
  admin: "Адміністратор",
};

export const DEFAULT_GAME_COVER = "assets/img/game-default.svg";

let gamesCache = DEFAULT_GAMES;

/** Поточний список ігор (оновлюється при кожній зміні games.json). */
export const getGames = () => gamesCache;
export const setGamesCache = (list) => {
  gamesCache = list;
};
export const findGame = (id) => gamesCache.find((g) => g.id === id) || null;
