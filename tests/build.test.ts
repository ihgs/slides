import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildDeck, checkDeck, exportPdf } from "../src/build.ts";
import { loadDeck } from "../src/deck.ts";
import { embedSvg } from "../src/embed.ts";
import { richText } from "../src/html.ts";
import { deckStatus } from "../src/status.ts";
import { copyDeck } from "./helpers.ts";

const DRAFT = "pages/current-issue/drafts/a.yaml";
const TIMEOUT = 60_000;

describe("部品", () => {
  test.each([
    ["**太字**と`a<b`", "<strong>太字</strong>と<code>a&lt;b</code>"],
    ["<script>&\"", "&lt;script&gt;&amp;&quot;"],
    ["一\n二", "一<br>二"],
    ["`**そのまま**`", "<code>**そのまま**</code>"],
  ])("richText(%j)", (source, html) => expect(richText(source)).toBe(html));

  test("アイコンを展開し、id とその参照に接頭辞を付ける", () => {
    const html = embedSvg(
      '<svg viewBox="0 0 9 9"><defs><marker id="m"/></defs><path marker-end="url(#m)"/><use href="icon:server" x="1" y="2" width="24" height="24"/><use href="#m"/></svg>',
      "説明",
      "v1-",
    );
    expect(html).toContain('id="v1-m"');
    expect(html).toContain("url(#v1-m)");
    expect(html).toContain('href="#v1-m"');
    expect(html).toContain('aria-label="説明"');
    expect(html).not.toContain("icon:");
    expect(html).toMatch(/<svg[^>]*stroke="currentColor"[^>]*x="1" y="2"|<svg width="24" height="24"[^>]*x="1" y="2"/);
  });
});

describe("build", () => {
  test("同じ入力からは同じ HTML になり、outline の値を引き継ぐ", () => {
    const deck = copyDeck();
    const first = buildDeck(deck.dir).output!.rendered.html;
    expect(buildDeck(deck.dir).output!.rendered.html).toBe(first);
    expect(first).toContain('<h1 class="title">在庫照合の手作業が欠品の主因になっている</h1>');
    expect(first.match(/<section class="slide /g)).toHaveLength(3);
    const ids = [...first.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("null のスロットは表示しない", () => {
    const deck = copyDeck();
    deck.edit(DRAFT, "slots:", "slots:\n  lead: null");
    expect(buildDeck(deck.dir).output!.rendered.html).not.toContain("欠品は担当者の問題ではなく");
  });

  test("検証でエラーがあれば出力しない", () => {
    const deck = copyDeck();
    deck.edit(DRAFT, "template: text-visual", "template: none");
    expect(buildDeck(deck.dir).output).toBeUndefined();
    expect(existsSync(join(deck.dir, "build"))).toBe(false);
  });
});

describe("check", () => {
  test("はみ出しをドラフトのエラーとして報告する", async () => {
    const deck = copyDeck();
    // 検証の上限内でも、改行を重ねると枠に収まらない
    const lines = "\\n".concat("あ\\n".repeat(16));
    deck.edit(DRAFT, "text: 差異に気づくのは欠品の後", `text: "${lines}い"`);
    const { issues } = await checkDeck(deck.dir);
    expect(issues).toContainEqual(
      expect.objectContaining({ level: "error", file: join(deck.dir, DRAFT), message: expect.stringMatching(/はみ出し/) }),
    );
  }, TIMEOUT);

  test("図の範囲から出た文字を報告する", async () => {
    const deck = copyDeck();
    deck.edit("pages/current-issue/svg/siloed-sites.svg", 'x="505" y="268"', 'x="595" y="268"');
    const { issues } = await checkDeck(deck.dir);
    expect(issues.map((i) => i.message)).toEqual([expect.stringMatching(/図の範囲.*本部/)]);
  }, TIMEOUT);
});

describe("pdf と status", () => {
  test("PDF まで作ると完了になり、内容を変えると build に戻る", async () => {
    const deck = copyDeck();
    const next = () => deckStatus(loadDeck(deck.dir).deck!).next;
    await checkDeck(deck.dir);
    expect(readdirSync(join(deck.dir, "build/screenshots"))).toEqual(["01-cover.png", "02-current-issue.png", "03-solution.png"]);
    expect(next()).toBe("slide-refine");

    const { pdf, issues } = await exportPdf(deck.dir);
    expect(issues).toEqual([]);
    expect(readFileSync(pdf!, "latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
    expect(next()).toBeNull();

    deck.edit(DRAFT, "手作業", "確認作業");
    expect(next()).toBe("slide-build");
  }, TIMEOUT);

  test("未選択のドラフトや未作成の SVG があれば PDF にしない", async () => {
    const deck = copyDeck();
    deck.edit("outline.yaml", "selected_draft: a", "selected_draft: null");
    deck.remove("pages/solution/svg/unified-data.svg");
    const { pdf, issues } = await exportPdf(deck.dir);
    expect(pdf).toBeUndefined();
    expect(issues.filter((i) => i.level === "error").map((i) => i.message)).toEqual([
      expect.stringMatching(/"cover" のドラフト/),
      expect.stringMatching(/"solution\/unified-data" の SVG/),
    ]);
  }, TIMEOUT);
});
