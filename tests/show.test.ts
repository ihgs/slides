import { get } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { loadDeck } from "../src/deck.ts";
import { renderShow, serveShow } from "../src/show.ts";
import { copyDeck, SAMPLE } from "./helpers.ts";

const load = (dir: string) => {
  const { deck } = loadDeck(dir);
  if (!deck) throw new Error("読み込めません");
  return deck;
};

test("show: ページの順番、ID、タイトルを並べて出す", () => {
  const html = renderShow(load(SAMPLE));
  expect(html).toContain("inventory-renewal");
  expect(html).toMatch(/1\.\s*<code>cover<\/code>/);
  expect(html).toMatch(/2\.\s*<code>current-issue<\/code>/);
  expect(html).toContain('id="page-solution"');
});

test("show: 図のイメージ案を、構成案のページと同じブロックに出す", () => {
  const deck = copyDeck();
  deck.write(
    "pages/solution/visuals.yaml",
    [
      "version: 1",
      "page: solution",
      "status: draft",
      "decision: 流れを図で見せる",
      "visuals:",
      "  - id: flow",
      "    kind: diagram",
      "    purpose: 流れを示す",
      "    description: 左から右へ 3 つの箱を並べる",
      "    aspect: landscape",
      "    alt: 3 つの箱",
      "",
    ].join("\n"),
  );
  const html = renderShow(load(deck.dir));
  const block = html.slice(html.indexOf('id="page-solution"'));
  expect(block).toContain("流れを図で見せる");
  expect(block).toContain("左から右へ 3 つの箱を並べる");
});

test("show: visuals.yaml がないページは、まだないと書く", () => {
  const deck = copyDeck();
  const html = renderShow(load(deck.dir));
  expect(html).toContain("図のイメージ案はまだありません");
});

test("show: 文章中の HTML は無効にする", () => {
  const deck = copyDeck();
  deck.edit("outline.yaml", "id: inventory-renewal", "id: inventory-renewal");
  const { deck: loaded } = loadDeck(deck.dir);
  loaded!.pages[0]!.outline.message = "<script>alert(1)</script>";
  const html = renderShow(loaded!);
  expect(html).not.toContain("<script>alert(1)</script>");
  expect(html).toContain("&lt;script&gt;");
});

let server: ReturnType<typeof serveShow> | undefined;
afterEach(() => server?.close());

const fetchText = (port: number, path = "/") =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    get({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    }).on("error", reject);
  });

test("show: サーバーは YAML を毎回読み直す", async () => {
  const deck = copyDeck();
  server = serveShow(deck.dir, 0);
  await new Promise((resolve) => server!.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  const first = await fetchText(port);
  expect(first.status).toBe(200);
  expect(first.body).toContain("inventory-renewal");
  const title = load(deck.dir).outline.data.title;
  deck.edit("outline.yaml", `title: ${title}`, "title: 直したあとのタイトル");
  expect((await fetchText(port)).body).toContain("直したあとのタイトル");
  expect((await fetchText(port, "/nothing")).status).toBe(404);
});

test("show: /drafts と /slides は描画した HTML を返し、フォントも配る", async () => {
  const deck = copyDeck();
  server = serveShow(deck.dir, 0);
  await new Promise((resolve) => server!.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  const drafts = await fetchText(port, "/drafts");
  expect(drafts.status).toBe(200);
  expect(drafts.body).toContain('class="draft-page"');
  expect(drafts.body).toContain('href="/slides"');
  const slides = await fetchText(port, "/slides");
  expect(slides.status).toBe(200);
  expect(slides.body).toContain('class="slide');
  expect((await fetchText(port, "/fonts/fonts.css")).status).toBe(200);
  expect((await fetchText(port, "/fonts/../package.json")).status).toBe(404);
});

test("show: エラーのあるデッキは、直し方つきのエラーを表示する", async () => {
  const deck = copyDeck();
  deck.edit("outline.yaml", "selected_draft: a", "selected_draft: zzz");
  server = serveShow(deck.dir, 0);
  await new Promise((resolve) => server!.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  const result = await fetchText(port, "/drafts");
  expect(result.status).toBe(500);
  expect(result.body).toContain("selected_draft");
});

test("show: どの画面にも、右下にほかの画面へのリンクを出す", async () => {
  const deck = copyDeck();
  server = serveShow(deck.dir, 0);
  await new Promise((resolve) => server!.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;
  for (const [path, others] of [
    ["/", ["/drafts", "/slides"]],
    ["/drafts", ["/", "/slides"]],
    ["/slides", ["/", "/drafts"]],
  ] as const) {
    const bar = (await fetchText(port, path)).body.match(/<div class="view-bar"[^>]*>(.*?)<\/div>/)?.[1];
    expect(bar, path).toBeDefined();
    for (const other of others) expect(bar).toContain(`href="${other}"`);
    expect(bar).not.toContain(`href="${path}"`);
  }
});

test("show: 左のメニューには画面の切り替えを出さない", () => {
  const nav = renderShow(load(copyDeck().dir)).match(/<nav>(.*?)<\/nav>/s)?.[1] ?? "";
  expect(nav).not.toContain('href="/drafts"');
  expect(nav).not.toContain('href="/slides"');
});
