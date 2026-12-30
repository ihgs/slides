import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { buildDeck } from "../src/build.ts";
import { loadLibrary } from "../src/library.ts";
import { ROOT } from "../src/paths.ts";
import { validateDeck } from "../src/validate.ts";
import { copyDeck, SAMPLE, writeSet } from "./helpers.ts";

type Deck = ReturnType<typeof copyDeck>;

/** "エラー種別 ファイル 項目" の形にして比べやすくする */
function summarize(deck: Deck): string[] {
  return validateDeck(deck.dir).map((i) => `${i.level} ${relative(deck.dir, i.file)} ${i.path ?? ""}`.trim());
}

const DRAFT = "pages/current-issue/drafts/a.yaml";
const VISUALS = "pages/current-issue/visuals.yaml";
const SVG = "pages/current-issue/svg/siloed-sites.svg";

test("サンプルのデッキは、エラーも警告もない", () => {
  expect(validateDeck(SAMPLE)).toEqual([]);
});

describe("エラー", () => {
  const cases: [name: string, change: (d: Deck) => void, expected: string][] = [
    ["必須項目がない", (d) => d.edit("outline.yaml", "goal: 来期予算での刷新着手を承認してもらう\n", ""), "outline.yaml goal"],
    ["未定義のキー", (d) => d.edit("outline.yaml", "tone:", "tome:"), "outline.yaml tome"],
    ["YAML の書式", (d) => d.edit("outline.yaml", "title: 在庫", "title: [在庫"), "outline.yaml"],
    ["デッキ ID とディレクトリ名の不一致", (d) => d.edit("outline.yaml", "id: inventory-renewal", "id: other"), "outline.yaml id"],
    ["存在しないテーマ", (d) => d.edit("outline.yaml", "theme: default", "theme: none"), "outline.yaml theme"],
    ["ページ ID の重複", (d) => d.edit("outline.yaml", "- id: solution", "- id: current-issue"), "outline.yaml pages[2].id"],
    ["存在しないページへの関連", (d) => d.edit("outline.yaml", "page: solution", "page: nowhere"), "outline.yaml pages[1].relations[0].page"],
    ["存在しないドラフトの選択", (d) => d.edit("outline.yaml", "selected_draft: a", "selected_draft: z"), "outline.yaml pages[0].selected_draft"],
    ["ドラフトのページ ID の不一致", (d) => d.edit(DRAFT, "page: current-issue", "page: solution"), `${DRAFT} page`],
    ["存在しないテンプレート", (d) => d.edit(DRAFT, "template: text-visual", "template: none"), `${DRAFT} template`],
    ["role に合わないテンプレート", (d) => d.edit("pages/cover/drafts/a.yaml", "template: cover\nslots:", "template: bullets\nslots:\n  points: [{ text: あ }, { text: い }]"), "pages/cover/drafts/a.yaml template"],
    ["存在しない図への参照", (d) => d.edit(DRAFT, "ref: siloed-sites", "ref: none"), `${DRAFT} slots.visual.ref`],
    ["定義にない選択肢", (d) => d.edit(DRAFT, "visual_side: right", "visual_side: top"), `${DRAFT} options.visual_side`],
    ["定義にないスロット", (d) => d.edit(DRAFT, "  visual:", "  footer: あ\n  visual:"), `${DRAFT} slots.footer`],
    ["文字数の超過", (d) => d.edit(DRAFT, "差異に気づくのは欠品の後", "あ".repeat(46)), `${DRAFT} slots.points[2].text`],
    ["outline から引き継ぐ文の文字数の超過", (d) => d.edit("outline.yaml", "title: 在庫照合の手作業が欠品の主因になっている", `title: ${"あ".repeat(41)}`), `${DRAFT} slots.title`],
    ["必須スロットを null にした", (d) => d.edit(DRAFT, "slots:", "slots:\n  title: null"), `${DRAFT} slots.title`],
    ["項目数の超過", (d) => d.edit(DRAFT, "  visual:", "    - text: 四\n    - text: 五\n  visual:"), `${DRAFT} slots.points`],
    ["©表記の文字数の超過", (d) => d.edit("outline.yaml", "theme: default", `theme: default\ncopyright: ${"あ".repeat(41)}`), "outline.yaml copyright"],
    ["数値をそのまま書いた", (d) => d.edit(DRAFT, "text: 差異に気づくのは欠品の後", "text: 2026"), `${DRAFT} slots.points[2].text`],
    ["存在しないアイコン", (d) => d.edit(VISUALS, "[warehouse,", "[no-such-icon,"), `${VISUALS} visuals[0].icons[0]`],
    ["画像がない", (d) => d.edit(VISUALS, "visuals:", "visuals:\n  - { id: photo, kind: image, purpose: 現場を見せる, src: a.png, aspect: square, alt: 倉庫 }"), `${VISUALS} visuals[0].src`],
    ["assets の外の画像", (d) => d.edit(VISUALS, "visuals:", "visuals:\n  - { id: photo, kind: image, purpose: 現場を見せる, src: ../a.png, aspect: square, alt: 倉庫 }"), `${VISUALS} visuals[0].src`],
  ];
  test.each(cases)("%s", (_name, change, expected) => {
    const deck = copyDeck();
    change(deck);
    expect(summarize(deck)).toContain(`error ${expected}`);
  });

  test("outline.yaml がない", () => {
    const deck = copyDeck();
    deck.remove("outline.yaml");
    expect(summarize(deck)).toEqual(["error outline.yaml"]);
  });

  test("行番号と直し方を含む", () => {
    const deck = copyDeck();
    deck.edit(DRAFT, "template: text-visual", "template: text-visul");
    expect(validateDeck(deck.dir)).toMatchObject([
      { line: 4, message: expect.stringMatching(/使えるもの: .*text-visual/) },
    ]);
  });
});

describe("SVG のエラー", () => {
  const RECT = '<rect x="218" y="206"';
  const cases: [name: string, from: string, to: string, element: string, message: RegExp][] = [
    ["使えない要素", "</svg>", "<script>alert(1)</script></svg>", "<script>", /使えません/],
    ["style 属性", RECT, `<rect style="fill:red" x="218" y="206"`, "<rect>", /style/],
    ["イベント属性", RECT, `<rect onclick="a()" x="218" y="206"`, "<rect>", /onclick/],
    ["直接書いた色", 'fill="var(--c-bg)"', 'fill="#fff"', "<rect>", /var\(/],
    ["テーマにない色", "var(--c-bg)", "var(--c-none)", "<rect>", /--c-none/],
    ["小さい文字", 'font-size="17"', 'font-size="12"', "<text>", /小さすぎ/],
    ["文字サイズの指定なし", ' font-size="17"', "", "<text>", /font-size を指定/],
    ["存在しないアイコン", "icon:building-2", "icon:none-such", "<use>", /none-such/],
    ["外部の参照", "icon:building-2", "https://example.com/a.svg", "<use>", /使えません/],
    ["存在しない id の参照", 'marker-end="url(#arrow)"', 'marker-end="url(#x)"', "<path>", /参照先/],
    ["外部 URL の url()", 'marker-end="url(#arrow)"', 'marker-end="url(https://e.com/#a)"', "<path>", /参照先/],
    ["viewBox がない", ' viewBox="0 0 600 460"', "", "<svg>", /viewBox/],
    ["width がある", "<svg ", '<svg width="600" ', "<svg>", /width/],
    ["id の重複", RECT, `<rect id="arrow" x="218" y="206"`, "<rect>", /重複/],
  ];
  test.each(cases)("%s", (_name, from, to, element, message) => {
    const deck = copyDeck();
    deck.edit(SVG, from, to);
    expect(validateDeck(deck.dir)).toContainEqual(
      expect.objectContaining({ level: "error", path: element, line: expect.any(Number), message: expect.stringMatching(message) }),
    );
  });

  test.each([
    ["閉じていないタグ", "</svg>", ""],
    ["エスケープしていない &", "本部", "A&B"],
    ["DOCTYPE", "<svg ", "<!DOCTYPE svg><svg "],
  ])("XML として読めない: %s", (_name, from, to) => {
    const deck = copyDeck();
    deck.edit(SVG, from, to);
    expect(summarize(deck)).toContain(`error ${SVG}`);
  });
});

describe("警告", () => {
  const cases: [name: string, change: (d: Deck) => void, expected: string][] = [
    ["採用したドラフトの SVG がない", (d) => d.remove(SVG), `${DRAFT} slots.visual.ref`],
    ["未確認の事項が残っている", (d) => d.edit("outline.yaml", "open_questions: []", "open_questions: [費用の根拠]"), "outline.yaml open_questions[0]"],
    ["labels の文字が図にない", (d) => d.edit(VISUALS, "[東京倉庫,", "[名古屋倉庫, 東京倉庫,"), SVG],
    ["図の文字が labels にない", (d) => d.edit(VISUALS, "[東京倉庫,", "["), SVG],
    ["縦横比の大きな違い", (d) => d.edit(SVG, "0 0 600 460", "0 0 600 300"), `${DRAFT} slots.visual.ref`],
    ["縮小で文字が小さくなる", (d) => d.edit(SVG, "0 0 600 460", "0 0 1200 920"), `${DRAFT} slots.visual.ref`],
    ["visuals.yaml にない SVG", (d) => d.write("pages/current-issue/svg/old.svg", "<svg/>"), "pages/current-issue/svg/old.svg"],
    ["outline.yaml にないページ", (d) => mkdirSync(join(d.dir, "pages/old-page")), "pages/old-page"],
  ];
  test.each(cases)("%s", (_name, change, expected) => {
    const deck = copyDeck();
    change(deck);
    expect(summarize(deck)).toEqual([`warning ${expected}`]);
  });

  test("同じテンプレートが 3 ページ続く", () => {
    const deck = copyDeck();
    deck.edit(
      "outline.yaml",
      "  - id: solution",
      "  - { id: extra, role: content, title: 追加, message: 追加, summary: 追加, selected_draft: a }\n  - id: solution",
    );
    mkdirSync(join(deck.dir, "pages/extra/drafts"), { recursive: true });
    deck.write("pages/extra/visuals.yaml", "version: 1\npage: extra\nstatus: approved\ndecision: 写真を使う\nvisuals:\n  - { id: p, kind: diagram, purpose: あ, description: い, aspect: landscape, alt: う }\n");
    deck.write("pages/extra/drafts/a.yaml", "version: 1\npage: extra\nconcept: 追加\ntemplate: text-visual\nslots:\n  points: [{ text: あ }]\n  visual: { ref: p }\n");
    expect(validateDeck(deck.dir).map((i) => i.message)).toContainEqual(expect.stringMatching(/3 ページ続いています/));
  });
});

test("選ばなかった案では、図と枠の寸法の違いを警告しない", () => {
  const deck = copyDeck();
  deck.edit(SVG, "0 0 600 460", "0 0 600 300");
  expect(summarize(deck)).toContain(`warning ${DRAFT} slots.visual.ref`);
  // 2 ページ目を、図を使わない b に替える
  const file = join(deck.dir, "outline.yaml");
  let n = 0;
  writeFileSync(file, readFileSync(file, "utf8").replace(/selected_draft: a/g, (s) => (++n === 2 ? "selected_draft: b" : s)));
  expect(summarize(deck)).not.toContain(`warning ${DRAFT} slots.visual.ref`);
});

describe("テンプレートセット", () => {
  /** ベースのテンプレートとテーマに、セット s を足したライブラリ。with で、セットにテンプレートを足せる */
  function libraryWithSet(base: string, withTemplate?: (setDir: string) => void) {
    const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    cpSync(join(ROOT, "templates/base"), join(root, "templates/base"), { recursive: true });
    cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
    const setDir = writeSet(root, "s", { theme: "red", base });
    withTemplate?.(setDir);
    return loadLibrary(root);
  }
  const useSet = (deck: Deck) => deck.edit("outline.yaml", "theme: default", "template_set: s");
  const errors = (deck: Deck, library: ReturnType<typeof loadLibrary>) =>
    validateDeck(deck.dir, library)
      .filter((i) => i.level === "error")
      .map((i) => `${relative(deck.dir, i.file)} ${i.path ?? ""} ${i.message}`);

  test("セットのテーマで描画する", () => {
    const deck = copyDeck();
    useSet(deck);
    const library = libraryWithSet("all");
    expect(errors(deck, library)).toEqual([]);
    const html = buildDeck(deck.dir, { library }).output!.rendered.html;
    expect(html).toContain("#a31621");
  });

  test("セットの base にないベーステンプレートは使えない", () => {
    const deck = copyDeck();
    useSet(deck);
    expect(errors(deck, libraryWithSet("[cover, bullets]"))).toEqual([
      expect.stringMatching(/^pages\/current-issue\/drafts\/a\.yaml template .*セット "s" では使えません.*使えるもの: cover, bullets/),
      expect.stringMatching(/^pages\/solution\/drafts\/a\.yaml template /),
    ]);
  });

  test("セットのテンプレートは、セットを指定しないデッキでは使えない", () => {
    const library = libraryWithSet("all", (setDir) => {
      const dir = join(setDir, "my-bullets");
      cpSync(join(ROOT, "templates/base/bullets"), dir, { recursive: true });
      for (const name of ["template.yaml", "style.css"]) {
        writeFileSync(join(dir, name), readFileSync(join(dir, name), "utf8").replaceAll("bullets", "my-bullets"));
      }
    });
    const deck = copyDeck();
    deck.edit(DRAFT, "template: text-visual", "template: my-bullets");
    expect(errors(deck, library)[0]).toMatch(/^pages\/current-issue\/drafts\/a\.yaml template .*template_set/);
  });

  test("セットが指定したカスタムのテーマは、セットを指定しないデッキでは使えない", () => {
    const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    cpSync(join(ROOT, "templates/base"), join(root, "templates/base"), { recursive: true });
    cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
    for (const id of ["mine", "free"]) cpSync(join(ROOT, "themes/base/red"), join(root, "themes/custom", id), { recursive: true });
    writeSet(root, "s", { theme: "mine" });
    const library = loadLibrary(root);

    const deck = copyDeck();
    deck.edit("outline.yaml", "theme: default", "theme: mine");
    expect(errors(deck, library)).toEqual([expect.stringMatching(/^outline\.yaml theme .*セット専用.*template_set: s/)]);
    // どのセットにも指定されていないカスタムのテーマは使える
    deck.edit("outline.yaml", "theme: mine", "theme: free");
    expect(errors(deck, library)).toEqual([]);
    // セットを使えば使える
    deck.edit("outline.yaml", "theme: free", "template_set: s");
    expect(errors(deck, library)).toEqual([]);
  });

  test.each([
    ["両方を書いた", "theme: default", "theme: default\ntemplate_set: s", "outline.yaml template_set"],
    ["どちらもない", "theme: default\n", "", "outline.yaml theme"],
    ["存在しないセット", "theme: default", "template_set: none", "outline.yaml template_set"],
  ])("%s", (_name, from, to, expected) => {
    const deck = copyDeck();
    deck.edit("outline.yaml", from, to);
    expect(errors(deck, libraryWithSet("all"))[0]).toMatch(new RegExp(`^${expected} `));
  });
});
