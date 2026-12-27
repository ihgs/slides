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

  test("©表記は全ページに、ページ番号は表紙以外に、テンプレートの指定した位置で出す", () => {
    const deck = copyDeck();
    deck.edit("outline.yaml", "theme: default", "theme: default\ncopyright: © 2026 <Example>");
    const html = buildDeck(deck.dir).output!.rendered.html;
    const footers = [...html.matchAll(/<footer class="slide-footer">[\s\S]*?<\/footer>/g)].map((m) => m[0]);
    expect(footers).toHaveLength(3);
    expect(footers[0]).toBe('<footer class="slide-footer"><span class="copyright at-left">© 2026 &lt;Example&gt;</span></footer>');
    expect(footers[1]).toBe(
      '<footer class="slide-footer"><span class="copyright at-left">© 2026 &lt;Example&gt;</span><span class="page-number at-right">2</span></footer>',
    );
  });

  test("©表記がなければ、ページ番号だけを出す", () => {
    const html = buildDeck(copyDeck().dir).output!.rendered.html;
    expect(html).not.toContain('class="copyright');
    expect(html).toContain('<footer class="slide-footer"><span class="page-number at-right">3</span></footer>');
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
    const errors = issues.filter((i) => i.level === "error");
    expect(errors.map((i) => i.message)).toEqual([expect.stringMatching(/図の範囲.*本部/)]);
  }, TIMEOUT);
});

describe("図の中の重なり", () => {
  const SVG = "pages/current-issue/svg/siloed-sites.svg";
  const check = async (added: string) => {
    const deck = copyDeck();
    deck.edit(SVG, "</svg>", `${added}</svg>`);
    return (await checkDeck(deck.dir)).issues;
  };
  const text = (y: number, s: string) => `<text x="300" y="${y}" font-size="20" fill="var(--c-text)">${s}</text>`;
  const line = '<line x1="250" y1="23" x2="420" y2="23" stroke="var(--c-text)"/>';
  // labels にない文字の警告を除く
  const overlaps = (issues: { level: string; message: string }[]) => issues.filter((i) => /重なって/.test(i.message));

  test("線が文字を横切ると警告する", async () => {
    expect(overlaps(await check(line + text(30, "重なる線")))).toEqual([
      expect.objectContaining({ level: "warning", message: expect.stringMatching(/線や図形.*重なる線/) }),
    ]);
  }, TIMEOUT);

  test("塗りのある札を挟めば警告しない", async () => {
    const badge = '<rect x="290" y="8" width="110" height="32" fill="var(--c-bg)"/>';
    expect(overlaps(await check(line + badge + text(30, "重なる線")))).toEqual([]);
  }, TIMEOUT);

  test("文字どうしが重なると警告する", async () => {
    expect(overlaps(await check(text(30, "ひとつめ") + text(34, "ふたつめ")))).toEqual([
      expect.objectContaining({ level: "warning", message: expect.stringMatching(/ひとつめ.*ふたつめ/) }),
    ]);
  }, TIMEOUT);
});

describe("check --page", () => {
  test("ほかのページのエラーを無視し、そのページだけを別の場所に出力する", async () => {
    const deck = copyDeck();
    deck.write("pages/solution/svg/unified-data.svg", "<svg>");
    const { issues, output } = await checkDeck(deck.dir, { page: "current-issue" });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    expect(output!.html).toBe(join(deck.dir, "build/pages/current-issue/index.html"));
    expect(output!.rendered.html).toContain('<span class="page-number at-right">2</span>');
    expect(readdirSync(output!.screenshots)).toEqual(["current-issue.png"]);
    expect(existsSync(join(deck.dir, "build/report.json"))).toBe(false);
  }, TIMEOUT);

  test("そのページのエラーでは止まる", async () => {
    const deck = copyDeck();
    deck.write("pages/current-issue/svg/siloed-sites.svg", "<svg>");
    expect((await checkDeck(deck.dir, { page: "current-issue" })).output).toBeUndefined();
  }, TIMEOUT);

  test("存在しないページ", async () => {
    const { issues } = await checkDeck(copyDeck().dir, { page: "none" });
    expect(issues[0]?.message).toMatch(/使えるもの: cover/);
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
