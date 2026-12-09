// GET /api/ssr-widget — повертає НЕ повну сторінку, а готовий шматок HTML (React SSR)
// плюс службові дані у JSON. Використовується кнопкою «Оновити» у віджеті стану.
import { Router } from "express";
import React from "react";
import { renderToString } from "react-dom/server";
import { wrap } from "../lib/http.js";
import { buildStatusProps } from "../ssr/render-page.js";
import { StatusWidget } from "../ssr/components.js";

const router = Router();

router.get(
  "/ssr-widget",
  wrap(async (req, res) => {
    const props = await buildStatusProps(req);
    const html = renderToString(React.createElement(StatusWidget, props));
    res.set("Cache-Control", "no-store").json({ html, theme: props.theme, stats: props.stats });
  })
);

export default router;
