# GebriesMods

> **Your game. Your vision. Unlimited possibilities.**

**GebriesMods** is a modern, high-performance web platform designed for hosting, sharing, and downloading video game modifications. Built as a full-stack application, it implements a robust architecture ranging from custom semantic markup and vanilla client-side interactivity to an asynchronous Python (FastAPI) REST backend, PostgreSQL persistence, and S3-compatible object storage (MinIO).

Every mod archive uploaded to the platform undergoes automated cryptographic verification (SHA-256) to ensure file integrity, preventing corruption or tampering. Large files are handled via an optimized chunked upload stream, ensuring stable distribution even for multi-gigabyte overhaul mods.

---

## 📄 License

This project is licensed under the **[MIT License](LICENSE)**. You are free to use, modify, and distribute this software for personal or commercial purposes.

---

## 👤 Author

**Ihor Lemeshko (@g3br1)**  

<a href="https://github.com/g3br1">
  <img src="https://github.com/g3br1.png" width="128" height="128" alt="Ihor Lemeshko" style="border-radius: 50%;" />
</a>

---

## 🏛 Architecture & Frontend Implementation

The frontend architecture is meticulously crafted from scratch to ensure optimal performance, accessibility, and modern web standards compliance:

- **Semantic HTML5 & Custom CSS Layouts:** Built from the ground up without pre-made CSS frameworks or UI libraries for core views. It relies on strict semantic markup (`header`, `nav`, `main`, `section`, `article`, `footer`), native CSS Box Model positioning, Flexbox, and CSS Grid. Styling uses external stylesheets incorporating comprehensive selector patterns (classes, IDs, attribute selectors, pseudo-classes, and pseudo-element combinators).
- **Vanilla JavaScript & DOM Manipulation:** Client-side interactivity is driven by modular JavaScript handling real-time form validation, input sanitization, and reactive DOM updates triggered by user events (`click`, `blur`, `change`, `submit`) without requiring full page reloads.
- **React & Vite Single-Page Application (SPA):** The dynamic interface is powered by React and Vite, organizing UI components into reactive widgets, interactive catalogs, and dashboards.
- **Asynchronous AJAX & State Management:** Data exchange with the backend is handled via asynchronous `fetch` requests, complete with user interface locking states (loaders/spinners/skeletons) to prevent duplicate requests and robust network error management.
- **Client-Side Routing:** Seamless multi-view navigation is managed through client-side routing.

---

## 🌟 Key Features

- **Guaranteed File Integrity (SHA-256):** Every uploaded archive is hashed upon arrival. The system verifies checksums to protect against corrupted downloads, incomplete transfers, or unauthorized file alterations.
- **Large File Chunked Streaming:** Optimized upload and download pipelines for heavy game archives (`.zip`, `.rar`, `.7z`, `.pak`) via MinIO object storage, preventing request timeouts and supporting network drops.
- **Multi-Versioning & Patch Control:** Creators can publish and maintain multiple versions of a mod mapped to specific game updates or DLC patches, complete with version histories and changelogs.
- **Interactive Catalog & Dynamic Filtering:** Instantaneous search and multi-parameter filtering by game, category, tags, upload date, and popularity metrics.
- **Modder Dashboard:** A dedicated space for creators to manage their publications, monitor download telemetry, and interact with followers.
- **Integrated Bug Tracker & Reviews:** Users can submit structured bug reports with attached logs/screenshots, alongside star ratings and community feedback.
- **RESTful API & Interactive Docs:** Fully documented endpoints powered by FastAPI with built-in Swagger UI (`/docs`) and ReDoc (`/redoc`).

---

## 🛠 Tech Stack

### Backend
- **Framework:** Python 3.12+ / FastAPI (Asynchronous high-performance web framework)
- **Database:** PostgreSQL + SQLAlchemy (ORM for robust relational data handling)
- **Object Storage:** MinIO (S3-compatible secure storage for heavy binary archives)
- **Data Validation:** Pydantic (Strict schema validation and settings management)
- **Security:** JWT Bearer Authentication & Password Hashing (Argon2 / Bcrypt)

### Frontend
- **Framework:** React + Vite (Modern, responsive single-page application client)
- **Styling:** Custom Vanilla CSS (Box Model, Flexbox, CSS Grid)
- **Interactivity:** Vanilla JavaScript (DOM manipulation, Event handling, AJAX/fetch API)

### Infrastructure
- **Containerization:** Docker & Docker Compose (Multi-service isolated orchestration)
- **Reverse Proxy:** Nginx (TLS termination and traffic proxying)
