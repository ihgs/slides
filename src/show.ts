import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { loadDeck, visualFile, type Deck, type DeckPage } from "./deck.ts";
import { formatIssue } from "./issues.ts";
import { loadLibrary } from "./library.ts";
import { ROOT } from "./paths.ts";
import { renderDeck, renderDrafts, type RenderedDeck } from "./render.ts";
import { validateDeck } from "./validate.ts";
import type { Visual } from "./types.ts";

/** 画面の切り替え。path は serveShow が返す URL のパス */
const VIEWS = [
  { path: "/", name: "構成案と図のイメージ案" },
  { path: "/drafts", name: "ドラフトの比較" },
  { path: "/slides", name: "スライド全体" },
] as const;

const viewLinks = (current: string): string =>
  VIEWS.map((v) => (v.path === current ? `<b>${v.name}</b>` : `<a href="${v.path}">${v.name}</a>`)).join(" ・ ");

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const RELATION_LABEL = { leads_to: "次へつなぐ", details: "詳しく述べる", supports: "裏づける", contrasts: "対比する" };
const APPROVAL = { draft: "未承認", approved: "承認済み" };

const CSS = `
body { margin: 0; font: 15px/1.7 "Noto Sans JP", system-ui, sans-serif; color: #1c2733; background: #f3f6fa; }
nav { position: fixed; inset: 0 auto 0 0; width: 280px; overflow-y: auto; padding: 16px; background: #fff; border-right: 1px solid #cfd8e3; box-sizing: border-box; }
nav .views { margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid #cfd8e3; font-size: 13px; line-height: 2; }
nav .views a { display: inline; padding: 0; }
nav a { display: block; padding: 6px 8px; border-radius: 6px; color: inherit; text-decoration: none; }
nav a:hover { background: #f3f6fa; }
nav small { display: block; color: #5b6b7c; }
main { margin-left: 280px; padding: 24px 32px 80px; }
section.page { margin: 24px 0; padding: 20px 24px; background: #fff; border: 1px solid #cfd8e3; border-radius: 10px; }
section.page > h2 { margin: 0 0 12px; font-size: 20px; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
h3 { margin: 0 0 8px; font-size: 14px; color: #5b6b7c; }
code { padding: 1px 6px; border-radius: 4px; background: #eef2f7; font-size: 13px; }
.tag { display: inline-block; margin: 0 4px 4px 0; padding: 0 8px; border-radius: 10px; background: #eef2f7; font-size: 12px; }
.q { margin: 0; padding-left: 20px; }
.pre { white-space: pre-wrap; margin: 4px 0; }
.visual { margin: 0 0 12px; padding: 10px 12px; border: 1px solid #cfd8e3; border-radius: 8px; }
.visual .svg { border: 1px solid #cfd8e3; background: var(--c-bg, #fff); }
.visual .svg svg { display: block; max-width: 100%; height: auto; }
.muted { color: #5b6b7c; }
@media (max-width: 1000px) { nav { position: static; width: auto; } main { margin-left: 0; } .cols { grid-template-columns: 1fr; } }
`;

function list(items: readonly string[] | undefined): string {
  return items && items.length > 0 ? `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>` : "";
}

function tags(items: readonly string[] | undefined): string {
  return (items ?? []).map((i) => `<span class="tag">${escapeHtml(i)}</span>`).join("");
}

function svgImage(deck: Deck, page: DeckPage, visual: Visual): string {
  const file = visualFile(deck, page, visual);
  if (visual.kind === "image" || !existsSync(file)) return `<p class="muted">SVG はまだありません</p>`;
  // 色はテーマの CSS 変数で指定されているので、<img> ではなく直接埋め込む
  return `<div class="svg" role="img" aria-label="${escapeHtml(visual.alt)}">${readFileSync(file, "utf8").replace(/^<\?xml[^>]*\?>\s*/, "")}</div>`;
}

function visualHtml(deck: Deck, page: DeckPage, visual: Visual): string {
  return `<div class="visual">
<div><code>${escapeHtml(visual.id)}</code> ${tags([visual.kind, visual.aspect])}</div>
<p class="pre"><strong>目的</strong> ${escapeHtml(visual.purpose)}</p>
${visual.description ? `<p class="pre">${escapeHtml(visual.description.trim())}</p>` : ""}
${"labels" in visual && visual.labels ? `<div>ラベル: ${tags(visual.labels)}</div>` : ""}
${"icons" in visual && visual.icons ? `<div>アイコン: ${tags(visual.icons)}</div>` : ""}
<p class="muted">代替テキスト: ${escapeHtml(visual.alt)}</p>
${svgImage(deck, page, visual)}
</div>`;
}

function pageHtml(deck: Deck, page: DeckPage, n: number): string {
  const o = page.outline;
  const titles = new Map(deck.pages.map((p) => [p.outline.id, p.outline.title]));
  const relations = (o.relations ?? []).map(
    (r) =>
      `<li>${RELATION_LABEL[r.type]}: <a href="#page-${escapeHtml(r.page)}"><code>${escapeHtml(r.page)}</code></a> ${escapeHtml(titles.get(r.page) ?? "")}${r.note ? `（${escapeHtml(r.note)}）` : ""}</li>`,
  );
  const v = page.visuals?.data;
  const visuals = v
    ? `<p class="muted">${APPROVAL[v.status]}</p><p class="pre">${escapeHtml(v.decision)}</p>${v.visuals.map((x) => visualHtml(deck, page, x)).join("")}`
    : `<p class="muted">図のイメージ案はまだありません</p>`;
  return `<section class="page" id="page-${escapeHtml(o.id)}">
<h2>${n}. <code>${escapeHtml(o.id)}</code> ${escapeHtml(o.title)} ${tags([o.role])}</h2>
<div class="cols">
<div>
<h3>構成案（outline.yaml）</h3>
<p><strong>${escapeHtml(o.message)}</strong></p>
<p>${escapeHtml(o.summary)}</p>
${list(o.key_points)}
${relations.length > 0 ? `<ul>${relations.join("")}</ul>` : ""}
${o.notes ? `<p class="muted pre">${escapeHtml(o.notes)}</p>` : ""}
</div>
<div>
<h3>図のイメージ案（visuals.yaml）</h3>
${visuals}
</div>
</div>
</section>`;
}

function themeCss(deck: Deck): string {
  const theme = loadLibrary().themes.get(deck.outline.data.theme);
  return theme ? readFileSync(theme.file, "utf8") : "";
}

/** 構成案と図のイメージ案をページごとに並べた HTML。読み取り専用で、同じ入力なら同じ結果になる。 */
export function renderShow(deck: Deck): string {
  const o = deck.outline.data;
  const nav = deck.pages
    .map(
      (p, i) =>
        `<a href="#page-${escapeHtml(p.outline.id)}">${i + 1}. ${escapeHtml(p.outline.title)}<small>${escapeHtml(p.outline.id)}${p.visuals ? "" : " ・図案なし"}</small></a>`,
    )
    .join("");
  const questions = o.open_questions?.length
    ? `<h3>未確認の事項（open_questions）</h3><ul class="q">${o.open_questions.map((q) => `<li>${escapeHtml(q)}</li>`).join("")}</ul>`
    : "";
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><title>${escapeHtml(o.title)}（構成案と図のイメージ案）</title><style>${themeCss(deck)}</style><style>${CSS}</style></head>
<body><nav><div class="views">${viewLinks("/")}</div>${nav}</nav><main>
<h1>${escapeHtml(o.title)} <code>${escapeHtml(o.id)}</code> ${tags([APPROVAL[o.status]])}</h1>
<p>${escapeHtml(o.summary)}</p>
<p><strong>読者</strong> ${escapeHtml(o.audience)}<br><strong>ゴール</strong> ${escapeHtml(o.goal)}</p>
${questions}
${deck.pages.map((p, i) => pageHtml(deck, p, i + 1)).join("\n")}
</main></body></html>
`;
}

const MIME: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

const FONTS = join(ROOT, "themes/fonts");

/** 画面の切り替えを、描画済みの HTML の右下に重ねる。 */
function withViewLinks(html: string, current: string): string {
  const bar =
    `<div style="position:fixed;right:12px;bottom:12px;z-index:9999;padding:6px 12px;border-radius:8px;` +
    `background:#fff;border:1px solid #cfd8e3;font:13px/1.8 system-ui,sans-serif;color:#1c2733">${viewLinks(current)}</div>`;
  return html.replace("<body>", () => `<body>${bar}`);
}

const send = (res: ServerResponse, status: number, type: string, body: string | Buffer) =>
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);

const errorPage = (text: string) => `<!DOCTYPE html><meta charset="utf-8"><pre style="white-space:pre-wrap">${escapeHtml(text)}</pre>`;

/**
 * リクエストのたびに YAML を読み直すので、ファイルを直したら再読み込みするだけで反映される。
 * /drafts と /slides は build/ に書き出さず、描画した HTML をそのまま返す（検査やスクリーンショットは check を使う）。
 */
export function serveShow(dir: string, port: number): Server {
  /** 最後に描画した HTML が参照する画像（URL のパス → ファイル） */
  let assets = new Map<string, string>();

  const render = (path: string): { status: number; html: string } => {
    const { deck, issues } = loadDeck(dir);
    if (!deck) return { status: 500, html: errorPage(issues.map(formatIssue).join("\n\n")) };
    if (path === "/") return { status: 200, html: renderShow(deck) };
    const library = loadLibrary();
    const errors = [...library.issues, ...validateDeck(dir, library)].filter((i) => i.level === "error");
    if (errors.length > 0) {
      const text = `エラーがあるため表示できません。直してから再読み込みしてください。\n\n${errors.map(formatIssue).join("\n\n")}`;
      return { status: 500, html: errorPage(text) };
    }
    const rendered: RenderedDeck = path === "/drafts" ? renderDrafts(deck, library) : renderDeck(deck, library);
    assets = new Map([...rendered.assets].map(([name, file]) => [`/${name}`, file]));
    return { status: 200, html: withViewLinks(rendered.html, path) };
  };

  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    if (VIEWS.some((v) => v.path === path)) {
      const { status, html } = render(path);
      send(res, status, "text/html; charset=utf-8", html);
      return;
    }
    const font = path.startsWith("/fonts/") ? path.slice("/fonts/".length) : undefined;
    const file = font !== undefined && readdirSync(FONTS).includes(font) ? join(FONTS, font) : assets.get(path);
    if (file && existsSync(file)) send(res, 200, MIME[extname(file).toLowerCase()] ?? "application/octet-stream", readFileSync(file));
    else send(res, 404, "text/plain; charset=utf-8", "Not Found");
  });
  return server.listen(port, "127.0.0.1");
}
