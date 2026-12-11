# G’s Mods — game modding platform

[🇺🇦 Українська версія](README.uk.md)

G’s Mods is a community site for game modifications, inspired by Nexus Mods. Players browse and download mods, authors publish them with archives, covers and screenshots, and administrators manage games, users and content. The site also has a community forum and a live search of the public [Modrinth](https://modrinth.com) catalog.

It is an educational project built with plain HTML/CSS/JavaScript, React and Node.js + Express. There is no database and no build step: data lives in JSON files, and React is served straight from `node_modules`.


## 📄 License

This project is licensed under the **[MIT License](LICENSE)**. You are free to use, modify, and distribute this software for personal or commercial purposes.


## Author

**Ihor Lemeshko (@g3br1)**  

<a href="https://github.com/g3br1">
  <img src="https://github.com/g3br1.png" width="128" height="128" alt="Ihor Lemeshko" style="border-radius: 50%;" />
</a>


## Features

- **Mod catalog.** Search, filter by game and category, sort by downloads, endorsements or date.
- **Mod pages.** Description, feature list, install steps, a versions table with downloads, screenshot gallery, endorsements and comments.
- **Publishing.** Authors upload a mod archive, an optional cover and screenshots, then add new versions later.
- **Mod management.** The author or an admin can change the cover, add or remove screenshots, and delete single versions or the whole mod.
- **Forum.** Five sections, topics, replies with quoting, pinned and locked topics, moderation.
- **Admin panel.** Games (with covers), user roles and blocking, mods, comments and bug reports.
- **Modrinth search.** A React widget that streams results from an external API while you scroll.
- **Light and dark themes.** Dark switches on automatically from 20:00 to 06:00, or follows the user’s choice.
- **Responsive layout** down to 390 px wide phones.
- **REST API** with 48 endpoints, documented with Swagger (OpenAPI 3).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3 (one stylesheet), vanilla JavaScript, React 18 (UMD, no JSX, no bundler) |
| Server | Node.js ≥ 18.17, Express 4, express-session |
| Server-side rendering | `react-dom/server` → `renderToString` into HTML templates |
| Auth | Session cookie (`httpOnly`, `sameSite=lax`), passwords hashed with bcrypt |
| Storage | JSON files in `server/data`, uploads in `server/uploads` |
| API docs | Swagger UI at `/api-docs.html` |

## Getting started

### Requirements

- [Node.js](https://nodejs.org) 18.17 or newer (npm comes with it)
- An internet connection for Google Fonts, Swagger UI and the Modrinth widget. The rest of the site works offline.

### Install and run

```bash
git clone <your-repo-url>
cd modvault
npm install
npm start
```

Then open **http://localhost:3000**.

For development, `npm run dev` restarts the server whenever a file changes.

> **Windows PowerShell:** if you see *“running scripts is disabled on this system”*, run `npm.cmd install` and `npm.cmd start` instead, or use the regular Command Prompt (`cmd`).

### Default account

On the first start the server creates an administrator if none exists:

| Login | Password | Role |
|---|---|---|
| `admin` | `admin12345` | administrator |

Change the password with the `ADMIN_PASSWORD` variable before the first start (see below). New users register on the **Login** page and choose the role **Player** or **Mod author**. Only an admin can grant the admin role.

### Configuration

All settings are optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `HOST` | `0.0.0.0` | Interface; `0.0.0.0` makes the site reachable from other computers on your network |
| `SESSION_SECRET` | development key | Secret that signs session cookies. **Set your own outside of local testing.** |
| `ADMIN_PASSWORD` | `admin12345` | Password for the auto-created `admin` account |

Example (macOS/Linux):

```bash
PORT=8080 SESSION_SECRET=change-me ADMIN_PASSWORD=strong-pass npm start
```

Example (Windows PowerShell):

```powershell
$env:PORT=8080; $env:SESSION_SECRET="change-me"; npm.cmd start
```

## Pages

| Page | What it shows |
|---|---|
| `/` (`index.html`) | Hero search, server status widget, popular mods (server-rendered) |
| `/games.html` | Game cards and a comparison table (server-rendered) |
| `/mod-details.html?id=N` | Mod page: details, files, gallery, comments, bug report, author tools |
| `/forum.html` | Forum; the view depends on `?category=`, `?topic=`, `?new=1` or `?q=` |
| `/auth.html` | Login and registration |
| `/app.html` | React app with hash routes: `#/mods`, `#/explore`, `#/upload`, `#/admin/:tab` |
| `/api-docs.html` | Swagger UI for the REST API |

## Roles and permissions

| Action | Guest | Player | Mod author | Admin |
|---|:---:|:---:|:---:|:---:|
| Browse mods, games and the forum | ✓ | ✓ | ✓ | ✓ |
| Download files, send bug reports | ✓ | ✓ | ✓ | ✓ |
| Comment, endorse, post on the forum | | ✓ | ✓ | ✓ |
| Publish mods and new versions | | | ✓ | ✓ |
| Manage a mod (cover, gallery, delete) | | | own mods | any mod |
| Add and edit games | | | | ✓ |
| Manage users, comments, reports, forum | | | | ✓ |

Permissions are checked on the server for every request. If an admin changes a user’s role or blocks them, it takes effect immediately.

## Uploads

| Type | Formats | Limit |
|---|---|---|
| Mod archive | `.zip`, `.7z`, `.rar`, `.jar`, `.pak` | 50 MB per file |
| Cover / screenshot | PNG, JPG, WEBP, GIF | 5 MB per image, up to 12 screenshots per mod |

Files are sent as raw bytes (`application/octet-stream`) with the file name in the `X-File-Name` header. The server detects the image type from the file contents, not the extension. SVG uploads are rejected because they can contain scripts. Uploaded images are served from `/media/…`.

## REST API

Full, interactive documentation is at **`/api-docs.html`**; the raw spec is at `/api/openapi.json`. Authentication uses the session cookie set by `POST /api/auth/login`.

| Group | Endpoints |
|---|---|
| Auth | `GET /api/auth/me` · `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` |
| Games | `GET /api/games` · `GET /api/games/:id` · `POST /api/games` · `PATCH /api/games/:id` · `DELETE /api/games/:id` · `POST`/`DELETE /api/games/:id/cover` |
| Mods | `GET /api/mods` (`q`, `game`, `category`, `sort`, `page`, `limit`) · `GET /api/mods/:id` · `POST /api/mods` · `DELETE /api/mods/:id` · `GET /api/categories` |
| Mod files | `POST /api/mods/:id/files?version=…` · `GET /api/mods/:id/files/:fileId/download` · `DELETE /api/mods/:id/files/:fileId` |
| Mod images | `POST`/`DELETE /api/mods/:id/cover` · `POST /api/mods/:id/gallery?alt=…` · `DELETE /api/mods/:id/gallery/:imageId` |
| Mod community | `POST /api/mods/:id/endorse` · `POST /api/mods/:id/reports` · `GET`/`POST /api/mods/:id/comments` · `PATCH`/`DELETE /api/comments/:id` |
| Forum | `GET /api/forum/categories` · `GET`/`POST /api/forum/topics` · `GET`/`PATCH`/`DELETE /api/forum/topics/:id` · `POST /api/forum/topics/:id/posts` · `PATCH`/`DELETE /api/forum/posts/:id` |
| Admin | `GET /api/admin/stats` · `GET /api/admin/users` · `PATCH`/`DELETE /api/admin/users/:id` · `GET /api/admin/comments` · `GET /api/admin/reports` · `PATCH`/`DELETE /api/admin/reports/:id` |
| Widgets | `GET /api/ssr-widget` — returns a server-rendered HTML fragment |

Example:

```bash
curl "http://localhost:3000/api/mods?game=sandbox-rpg&sort=downloads&page=1&limit=6"
```

Errors come back as JSON with an HTTP status code, for example `{ "error": "Мод не знайдено." }` with `404`. Error messages are in Ukrainian.

## Project structure

```
public/                    everything the browser can load
  index.html, games.html, mod-details.html, auth.html, forum.html, app.html, api-docs.html
  css/style.css            the only stylesheet (table of contents at the top)
  js/layout.js             shared: menu, theme switch, user block in the header
  js/auth.js               login and registration form
  js/mod-page.js           comments, endorsements, bug report, author tools
  js/forum.js              forum views
  js/ssr-widget.js         refreshes the server-rendered status widget
  js/app/                  React app: core.js, router.js, pages/, components/
  assets/img/              logo, banner, default covers
server/
  index.js                 entry point: middleware, routes, error handling, first-run seeding
  lib/                     JSON store with a write queue, permissions, images, catalogs
  routes/                  REST API: auth, games, mods, comments, forum, admin, widget
  ssr/                     React components rendered on the server and the page renderer
  openapi.js               OpenAPI 3 spec for Swagger
  data/                    JSON “database”: users, games, mods, comments, reports, forum
  uploads/                 mod archives; uploads/images — covers and screenshots
package.json
```

### How server-side rendering works

HTML files in `public/` are templates. When a page is requested, the server finds markers like `<!--SSR:status-->`, renders React components with `renderToString`, and inserts the result. It also sets `data-theme` on `<html>` from the `theme` cookie or the server time. The home page, mod page and games page are rendered this way.

### How data is stored

Each collection is a JSON array in `server/data/<name>.json`. All writes go through one queue and are saved atomically (written to a temp file, then renamed), so parallel requests never corrupt a file. On first start the server creates the `admin` account, moves the built-in game list to `games.json` and creates a pinned *Forum rules* topic.

## Security notes

- Passwords are stored only as bcrypt hashes; the session is regenerated after login.
- Only `public/` is served as static files, so `server/data` (including password hashes) is never exposed.
- Image uploads are validated by content; archive uploads by extension and size.
- User text is escaped before it is inserted into the page.
- This is a learning project: before deploying publicly, set `SESSION_SECRET`, change the admin password and run behind HTTPS.

## Troubleshooting

| Problem | Fix |
|---|---|
| `running scripts is disabled on this system` (PowerShell) | Use `npm.cmd install` / `npm.cmd start`, or `cmd` |
| `app.html` shows “Не вдалося завантажити React” | Run `npm install`. The project needs **React 18**, because React 19 has no browser (UMD) build. Versions are pinned in `package.json` |
| Swagger page or Modrinth tab is empty | They load from the internet (CDN / api.modrinth.com). Check your connection |
| Fonts look different | Google Fonts are blocked or offline; system fonts are used instead |
| Forgot the admin password | If `admin` is the only administrator: stop the server, delete its entry from `server/data/users.json`, then start again with `ADMIN_PASSWORD=…` |

## What not to commit

`node_modules/` is listed in `.gitignore`; anyone can restore it with `npm install`. Before making the repository public, also consider clearing personal accounts from `server/data/users.json` and removing test uploads from `server/uploads/`.

## Course requirements

The project covers six lab assignments of the *Web technologies & React* course: site structure, semantic HTML/CSS, JavaScript events, React with AJAX, a Node.js server with SSR and authentication, and a REST API with React routing. The detailed mapping of every requirement to the code is in the [Ukrainian README](README.uk.md#відповідність-вимогам).
