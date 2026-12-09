// Документація REST API у форматі OpenAPI 3 (Swagger). Переглядається на /api-docs.html.
const json = (schema) => ({ content: { "application/json": { schema } } });
const ok = (description, schema = { type: "object" }) => ({ description, ...json(schema) });
const err = { description: "Помилка", ...json({ $ref: "#/components/schemas/Error" }) };
const idParam = (name = "id", description = "Ідентифікатор") => ({
  name,
  in: "path",
  required: true,
  description,
  schema: { type: "integer", minimum: 1 },
});
const pageParams = [
  { name: "page", in: "query", schema: { type: "integer", default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer" } },
];

export default {
  openapi: "3.0.3",
  info: {
    title: "ModVault REST API",
    version: "1.0.0",
    description:
      "API сайту ігрового модингу ModVault. Авторизація — через cookie-сесію `gebriemods.sid` (спершу виконайте POST /api/auth/login).",
  },
  servers: [{ url: "/" }],
  tags: [
    { name: "Auth", description: "Реєстрація та сесія" },
    { name: "Games", description: "Каталог ігор (зміни — лише admin)" },
    { name: "Mods", description: "Каталог модів і файли" },
    { name: "Comments", description: "Коментарі" },
    { name: "Forum", description: "Форум: розділи, теми, повідомлення" },
    { name: "Admin", description: "Лише для адміністратора" },
    { name: "Widgets", description: "Фрагменти HTML" },
  ],
  components: {
    schemas: {
      Error: { type: "object", properties: { error: { type: "string" } } },
      User: {
        type: "object",
        properties: {
          id: { type: "integer" },
          username: { type: "string" },
          email: { type: "string" },
          role: { type: "string", enum: ["user", "modder", "admin"] },
        },
      },
      ModFile: {
        type: "object",
        properties: {
          id: { type: "integer" },
          version: { type: "string" },
          gameVersion: { type: "string" },
          fileName: { type: "string" },
          size: { type: "integer" },
          status: { type: "string" },
          downloadUrl: { type: "string" },
        },
      },
      Mod: {
        type: "object",
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          gameId: { type: "string" },
          gameTitle: { type: "string" },
          category: { type: "string" },
          author: { type: "string" },
          summary: { type: "string" },
          downloads: { type: "integer" },
          endorsements: { type: "integer" },
          latestVersion: { type: "string", nullable: true },
          files: { type: "array", items: { $ref: "#/components/schemas/ModFile" } },
        },
      },
      Comment: {
        type: "object",
        properties: {
          id: { type: "integer" },
          modId: { type: "integer" },
          author: { type: "string" },
          text: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time", nullable: true },
          canEdit: { type: "boolean" },
        },
      },
    },
  },
  paths: {
    "/api/auth/me": {
      get: { tags: ["Auth"], summary: "Поточний користувач", responses: { 200: ok("Стан сесії") } },
    },
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Реєстрація (пароль зберігається як bcrypt-хеш)",
        requestBody: json({
          type: "object",
          required: ["username", "email", "password"],
          properties: {
            username: { type: "string" },
            email: { type: "string" },
            password: { type: "string", minLength: 6 },
            role: { type: "string", enum: ["user", "modder"] },
          },
        }),
        responses: { 201: ok("Створено"), 400: err, 409: err },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Вхід за логіном або email",
        requestBody: json({
          type: "object",
          properties: { login: { type: "string" }, password: { type: "string" } },
        }),
        responses: { 200: ok("Успіх"), 401: err, 403: err },
      },
    },
    "/api/auth/logout": { post: { tags: ["Auth"], summary: "Вихід", responses: { 200: ok("Сесію завершено") } } },

    "/api/games": {
      get: { tags: ["Games"], summary: "Список ігор (з кількістю модів) і категорій модів", responses: { 200: ok("Довідник") } },
      post: {
        tags: ["Games"],
        summary: "Додати гру (admin)",
        requestBody: json({
          type: "object",
          required: ["title"],
          properties: {
            title: { type: "string", minLength: 2 },
            id: { type: "string", description: "Адреса латиницею; якщо порожньо — з назви" },
            genre: { type: "string" },
            gameVersion: { type: "string" },
            loader: { type: "string" },
            description: { type: "string", maxLength: 300 },
          },
        }),
        responses: { 201: ok("Створено"), 400: err, 403: err, 409: err },
      },
    },
    "/api/games/{id}": {
      get: { tags: ["Games"], summary: "Одна гра", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Гра"), 404: err } },
      patch: {
        tags: ["Games"],
        summary: "Редагувати гру (admin)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: json({ type: "object", properties: { title: { type: "string" }, genre: { type: "string" }, gameVersion: { type: "string" }, loader: { type: "string" }, description: { type: "string" } } }),
        responses: { 200: ok("Оновлено"), 403: err, 404: err },
      },
      delete: {
        tags: ["Games"],
        summary: "Видалити гру (admin; лише якщо в неї немає модів)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: ok("Видалено"), 403: err, 409: err },
      },
    },
    "/api/games/{id}/cover": {
      post: {
        tags: ["Games"],
        summary: "Обкладинка гри (admin; PNG/JPG/WEBP/GIF до 5 МБ)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        responses: { 201: ok("Готово"), 400: err, 403: err },
      },
      delete: { tags: ["Games"], summary: "Прибрати обкладинку гри (admin)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Готово") } },
    },
    "/api/mods": {
      get: {
        tags: ["Mods"],
        summary: "Пошук і фільтрація модів (порціями)",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "game", in: "query", schema: { type: "string" } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["downloads", "endorsements", "new", "updated"] } },
          { name: "author", in: "query", schema: { type: "string", enum: ["me"] } },
          ...pageParams,
        ],
        responses: { 200: ok("Сторінка результатів") },
      },
      post: {
        tags: ["Mods"],
        summary: "Створити мод (modder/admin)",
        requestBody: json({
          type: "object",
          required: ["title", "gameId", "summary"],
          properties: {
            title: { type: "string" },
            gameId: { type: "string" },
            category: { type: "string" },
            summary: { type: "string" },
            description: { type: "string" },
            features: { type: "string", description: "Кожен пункт з нового рядка" },
            installSteps: { type: "string" },
          },
        }),
        responses: { 201: ok("Створено"), 400: err, 401: err, 403: err, 409: err },
      },
    },
    "/api/mods/{id}": {
      get: { tags: ["Mods"], summary: "Картка мода", parameters: [idParam()], responses: { 200: ok("Мод"), 404: err } },
      delete: { tags: ["Mods"], summary: "Видалити мод (автор/admin)", parameters: [idParam()], responses: { 200: ok("Видалено"), 403: err } },
    },
    "/api/mods/{id}/files": {
      post: {
        tags: ["Mods"],
        summary: "Завантажити файл мода на сервер",
        description: "Тіло запиту — сирі байти файлу. Ім'я файлу передається в заголовку X-File-Name (URL-encoded).",
        parameters: [
          idParam(),
          { name: "version", in: "query", required: true, schema: { type: "string" } },
          { name: "gameVersion", in: "query", schema: { type: "string" } },
          { name: "X-File-Name", in: "header", required: true, schema: { type: "string" } },
        ],
        requestBody: { content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        responses: { 201: ok("Файл додано"), 400: err, 403: err, 409: err },
      },
    },
    "/api/mods/{id}/files/{fileId}/download": {
      get: {
        tags: ["Mods"],
        summary: "Завантажити файл мода з сервера",
        parameters: [idParam(), idParam("fileId", "Ідентифікатор файлу")],
        responses: { 200: { description: "Файл (attachment)" }, 404: err },
      },
    },
    "/api/mods/{id}/files/{fileId}": {
      delete: {
        tags: ["Mods"],
        summary: "Видалити окрему версію (автор/admin)",
        parameters: [idParam(), idParam("fileId", "Ідентифікатор файлу")],
        responses: { 200: ok("Видалено"), 403: err, 404: err },
      },
    },
    "/api/mods/{id}/cover": {
      post: {
        tags: ["Mods"],
        summary: "Завантажити обкладинку (PNG/JPG/WEBP/GIF до 5 МБ, автор/admin)",
        description: "Тіло — сирі байти зображення (application/octet-stream). Тип перевіряється за вмістом файлу.",
        parameters: [idParam()],
        requestBody: { content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        responses: { 201: ok("Обкладинку змінено"), 400: err, 403: err },
      },
      delete: { tags: ["Mods"], summary: "Повернути стандартну обкладинку гри", parameters: [idParam()], responses: { 200: ok("Готово"), 403: err } },
    },
    "/api/mods/{id}/gallery": {
      post: {
        tags: ["Mods"],
        summary: "Додати скріншот у галерею (до 12 зображень, автор/admin)",
        parameters: [idParam(), { name: "alt", in: "query", description: "Підпис до зображення", schema: { type: "string" } }],
        requestBody: { content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        responses: { 201: ok("Додано"), 400: err, 403: err },
      },
    },
    "/api/mods/{id}/gallery/{imageId}": {
      delete: {
        tags: ["Mods"],
        summary: "Видалити скріншот (автор/admin)",
        parameters: [idParam(), idParam("imageId", "Ідентифікатор зображення")],
        responses: { 200: ok("Видалено"), 403: err, 404: err },
      },
    },
    "/api/mods/{id}/endorse": {
      post: { tags: ["Mods"], summary: "Схвалити / зняти схвалення", parameters: [idParam()], responses: { 200: ok("Новий стан") } },
    },
    "/api/mods/{id}/reports": {
      post: {
        tags: ["Mods"],
        summary: "Звіт про помилку",
        parameters: [idParam()],
        requestBody: json({
          type: "object",
          properties: {
            reporter: { type: "string" },
            severity: { type: "string", enum: ["minor", "gameplay", "crash"] },
            description: { type: "string" },
          },
        }),
        responses: { 201: ok("Прийнято"), 400: err },
      },
    },
    "/api/mods/{id}/comments": {
      get: {
        tags: ["Comments"],
        summary: "Коментарі до мода порціями",
        parameters: [idParam(), ...pageParams],
        responses: { 200: ok("Сторінка коментарів") },
      },
      post: {
        tags: ["Comments"],
        summary: "Додати коментар (авторизовані)",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { text: { type: "string", maxLength: 500 } } }),
        responses: { 201: ok("Створено", { type: "object", properties: { comment: { $ref: "#/components/schemas/Comment" } } }), 401: err },
      },
    },
    "/api/comments/{id}": {
      patch: {
        tags: ["Comments"],
        summary: "Редагувати коментар (автор/admin)",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { text: { type: "string" } } }),
        responses: { 200: ok("Оновлено"), 403: err, 404: err },
      },
      delete: { tags: ["Comments"], summary: "Видалити коментар (автор/admin)", parameters: [idParam()], responses: { 200: ok("Видалено"), 403: err } },
    },

    "/api/forum/categories": {
      get: { tags: ["Forum"], summary: "Розділи форуму з лічильниками та останньою темою", responses: { 200: ok("Розділи") } },
    },
    "/api/forum/topics": {
      get: {
        tags: ["Forum"],
        summary: "Теми (закріплені — першими)",
        parameters: [
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["activity", "new"] } },
          ...pageParams,
        ],
        responses: { 200: ok("Сторінка тем") },
      },
      post: {
        tags: ["Forum"],
        summary: "Створити тему (авторизовані)",
        requestBody: json({
          type: "object",
          required: ["categoryId", "title", "text"],
          properties: { categoryId: { type: "string" }, title: { type: "string", minLength: 5 }, text: { type: "string", minLength: 10 } },
        }),
        responses: { 201: ok("Створено"), 400: err, 401: err, 403: err },
      },
    },
    "/api/forum/topics/{id}": {
      get: { tags: ["Forum"], summary: "Тема з повідомленнями порціями", parameters: [idParam(), pageParams[0]], responses: { 200: ok("Тема"), 404: err } },
      patch: {
        tags: ["Forum"],
        summary: "Закріпити / закрити / перенести тему (admin)",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { pinned: { type: "boolean" }, locked: { type: "boolean" }, categoryId: { type: "string" } } }),
        responses: { 200: ok("Оновлено"), 403: err },
      },
      delete: { tags: ["Forum"], summary: "Видалити тему (admin або автор без відповідей)", parameters: [idParam()], responses: { 200: ok("Видалено"), 403: err } },
    },
    "/api/forum/topics/{id}/posts": {
      post: {
        tags: ["Forum"],
        summary: "Відповісти в темі",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { text: { type: "string" } } }),
        responses: { 201: ok("Додано"), 401: err, 403: err },
      },
    },
    "/api/forum/posts/{id}": {
      patch: {
        tags: ["Forum"],
        summary: "Редагувати повідомлення (автор/admin)",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { text: { type: "string" } } }),
        responses: { 200: ok("Оновлено"), 403: err },
      },
      delete: { tags: ["Forum"], summary: "Видалити повідомлення (автор/admin)", parameters: [idParam()], responses: { 200: ok("Видалено"), 400: err, 403: err } },
    },

    "/api/admin/stats": { get: { tags: ["Admin"], summary: "Зведена статистика", responses: { 200: ok("Статистика"), 403: err } } },
    "/api/admin/users": {
      get: { tags: ["Admin"], summary: "Список користувачів", parameters: [{ name: "q", in: "query", schema: { type: "string" } }], responses: { 200: ok("Користувачі") } },
    },
    "/api/admin/users/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "Змінити роль / заблокувати",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { role: { type: "string", enum: ["user", "modder", "admin"] }, blocked: { type: "boolean" } } }),
        responses: { 200: ok("Оновлено"), 400: err },
      },
      delete: { tags: ["Admin"], summary: "Видалити користувача", parameters: [idParam()], responses: { 200: ok("Видалено") } },
    },
    "/api/admin/comments": { get: { tags: ["Admin"], summary: "Усі коментарі (модерація)", parameters: pageParams, responses: { 200: ok("Коментарі") } } },
    "/api/admin/reports": {
      get: { tags: ["Admin"], summary: "Звіти про помилки", parameters: [{ name: "status", in: "query", schema: { type: "string", enum: ["new", "resolved"] } }], responses: { 200: ok("Звіти") } },
    },
    "/api/admin/reports/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "Змінити статус звіту",
        parameters: [idParam()],
        requestBody: json({ type: "object", properties: { status: { type: "string", enum: ["new", "resolved"] } } }),
        responses: { 200: ok("Оновлено") },
      },
      delete: { tags: ["Admin"], summary: "Видалити звіт", parameters: [idParam()], responses: { 200: ok("Видалено") } },
    },
    "/api/ssr-widget": {
      get: {
        tags: ["Widgets"],
        summary: "Готовий HTML-фрагмент віджета стану (React SSR)",
        responses: { 200: ok("HTML + тема", { type: "object", properties: { html: { type: "string" }, theme: { type: "string" } } }) },
      },
    },
  },
};
