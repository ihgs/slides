import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { buildDeck, checkDeck } from "../src/build.ts";
import { loadLibrary } from "../src/library.ts";
import { ROOT } from "../src/paths.ts";
import { checkTemplate } from "../src/template-check.ts";
import { checkTheme, checkThemeFile } from "../src/theme-check.ts";
import { copyDeck, MY_EXAMPLES, writeSet } from "./helpers.ts";

const TIMEOUT = 60_000;


describe("ベーステンプレートは、最少でも上限でも枠に収まる", () => {
  test.each([...loadLibrary().templates.keys()])("%s", async (id) => {
    expect((await checkTemplate(id)).issues).toEqual([]);
  }, TIMEOUT);
});

/** text-visual を custom に複製し、一部を書き換えたライブラリを作る。examples を渡すと examples.yaml も置く */
function customLibrary(file: string, from: string, to: string, examples?: string) {
  const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(join(ROOT, "build/templates/my-visual"), { recursive: true, force: true });
  });
  const dir = join(writeSet(root, "my-set"), "my-visual");
  cpSync(join(ROOT, "templates/base/text-visual"), dir, { recursive: true });
  cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
  for (const name of readdirSync(dir)) {
    writeFileSync(join(dir, name), readFileSync(join(dir, name), "utf8").replaceAll("text-visual", "my-visual"));
  }
  const before = readFileSync(join(dir, file), "utf8");
  if (!before.includes(from)) throw new Error(`"${from}" がありません`);
  writeFileSync(join(dir, file), before.replace(from, () => to));
  rmSync(join(dir, "examples.yaml"), { force: true });
  if (examples !== undefined) writeFileSync(join(dir, "examples.yaml"), examples);
  return loadLibrary(root);
}

describe("template-check が見つける問題", () => {
  test("問題のないカスタムテンプレートは通る", async () => {
    const library = customLibrary("template.yaml", "name: テキスト＋図", "name: 自作");
    expect((await checkTemplate("my-visual", library)).issues).toEqual([]);
  }, TIMEOUT);

  test("上限の文字数で枠からはみ出す", async () => {
    const library = customLibrary("template.yaml", "max_chars: 36", "max_chars: 120");
    const { issues } = await checkTemplate("my-visual", library);
    expect(issues.map((i) => i.path)).toEqual(["max-visual_side-left", "max-visual_side-right"]);
  }, TIMEOUT);

  test("図の枠が宣言した大きさと違う", async () => {
    const library = customLibrary("style.css", "height: 460px", "height: 300px");
    const { issues } = await checkTemplate("my-visual", library);
    expect(issues).toHaveLength(4);
    expect(issues[0]?.message).toMatch(/600×300.*600×460/);
  }, TIMEOUT);

  test("examples.yaml の例も、自動生成の例と一緒に描画して検査する", async () => {
    const library = customLibrary("template.yaml", "name: テキスト＋図", "name: 自作", MY_EXAMPLES);
    const { issues, output } = await checkTemplate("my-visual", library);
    expect(issues).toEqual([]);
    expect(readdirSync(output!.screenshots).sort()).toEqual([
      "example-short.png",
      "example-typical.png",
      "max-visual_side-left.png",
      "max-visual_side-right.png",
      "min-visual_side-left.png",
      "min-visual_side-right.png",
    ]);
    expect(readFileSync(output!.html, "utf8")).toContain("3 拠点が別々の表で在庫を管理している図");
  }, TIMEOUT);

  test("examples.yaml の誤りは、ファイルと項目を示すエラーにする", async () => {
    const broken = MY_EXAMPLES.replace("title: 在庫照合の現状", `title: ${"あ".repeat(40)}`).replace("id: short", "id: typical").replace("template: my-visual", "template: other");
    const library = customLibrary("template.yaml", "name: テキスト＋図", "name: 自作", broken);
    const { issues } = await checkTemplate("my-visual", library);
    expect(issues.map((i) => `${i.file.endsWith("examples.yaml") ? "examples.yaml" : i.file} ${i.path}`)).toEqual([
      "examples.yaml template",
      "examples.yaml examples[1].id",
      "examples.yaml examples[0].slots.title",
    ]);
  }, TIMEOUT);

  test("存在しないテンプレート", async () => {
    expect((await checkTemplate("none")).issues[0]?.message).toMatch(/使えるもの: .*bullets/);
  });

  test("ページ番号と©表記を同じ位置にした", () => {
    const library = customLibrary("template.yaml", "slots:", "footer: { page_number: left }\nslots:");
    expect(library.issues).toEqual([
      expect.objectContaining({ path: "footer.page_number", message: expect.stringMatching(/copyright と同じ位置/) }),
    ]);
  });

  test("本文がフッターに重なる", async () => {
    const library = customLibrary("style.css", ".t-my-visual .body {", ".t-my-visual .header { position: absolute; left: 0; bottom: 0; }\n.t-my-visual .body {");
    const { issues } = await checkTemplate("my-visual", library);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => /フッター（©表記）に重なって/.test(i.message))).toBe(true);
  }, TIMEOUT);
});

// 見本は examples.yaml に置き、gallery で一覧にする。カスタムは slide-template で増やすものなので、必須にするのはベースだけ
test("全ベーステンプレートに examples.yaml がある", () => {
  const baseDir = join(ROOT, "templates", "base");
  const base = [...loadLibrary().templates].filter(([, t]) => t.dir.startsWith(baseDir));
  expect(base.map(([id]) => id)).toContain("agenda");
  expect(base.filter(([, t]) => !existsSync(join(t.dir, "examples.yaml"))).map(([id]) => id)).toEqual([]);
});

describe("ドラフトの比較", () => {
  test("全ドラフトを並べ、採用した案に印を付け、未作成の図は仮枠にする", () => {
    const deck = copyDeck();
    deck.remove("pages/current-issue/svg/siloed-sites.svg");
    const { html } = buildDeck(deck.dir, { drafts: true }).output!.rendered;
    expect(html.match(/<figure class="draft">/g)).toHaveLength(4);
    expect(html.match(/class="selected"/g)).toHaveLength(3);
    expect(html).toContain("visual-placeholder");
  });

  test("図の仮枠に入りきらない説明は、はみ出しとして扱わない", async () => {
    const deck = copyDeck();
    deck.remove("pages/current-issue/svg/siloed-sites.svg");
    const file = "pages/current-issue/visuals.yaml";
    deck.edit(file, "    description: |\n", `    description: |\n${"      長い説明の行です。\n".repeat(60)}`);
    const { issues } = await checkDeck(deck.dir, { drafts: true });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
  }, TIMEOUT);

  test("採用していない案のはみ出しも見つけ、通常の検査の記録は変えない", async () => {
    const deck = copyDeck();
    const draft = "pages/current-issue/drafts/b.yaml";
    deck.edit(draft, "text: 差異に気づくのは欠品の後", `text: "${"あ\\n".repeat(16)}い"`);
    const { issues } = await checkDeck(deck.dir, { drafts: true });
    expect(issues.filter((i) => i.level === "error").map((i) => i.file)).toContain(join(deck.dir, draft));
    expect(readdirSync(join(deck.dir, "build"))).not.toContain("report.json");
    expect(readdirSync(join(deck.dir, "build/screenshots-drafts"))).toEqual([
      "cover-a.png", "current-issue-a.png", "current-issue-b.png", "solution-a.png",
    ]);
  }, TIMEOUT);
});

describe("セットのテーマでの検査", () => {
  /**
   * ベースは cover と text-visual だけ。セット a はテーマ default、セット b はセット専用のテーマ mine（red の複製）を使い、
   * それぞれ text-visual の複製（a-visual、b-visual）を持つ
   */
  function setsLibrary() {
    const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
    onTestFinished(() => {
      rmSync(root, { recursive: true, force: true });
      for (const dir of ["build/templates/a-visual", "build/templates/b-visual", "build/themes/mine"]) rmSync(join(ROOT, dir), { recursive: true, force: true });
    });
    for (const id of ["cover", "text-visual"]) cpSync(join(ROOT, "templates/base", id), join(root, "templates/base", id), { recursive: true });
    cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
    cpSync(join(ROOT, "themes/base/red"), join(root, "themes/custom/mine"), { recursive: true });
    const sets = { a: writeSet(root, "a"), b: writeSet(root, "b", { theme: "mine", base: "[cover]" }) };
    for (const [set, setDir] of Object.entries(sets)) {
      const dir = join(setDir, `${set}-visual`);
      cpSync(join(ROOT, "templates/base/text-visual"), dir, { recursive: true });
      rmSync(join(dir, "examples.yaml"), { force: true });
      for (const name of readdirSync(dir)) {
        writeFileSync(join(dir, name), readFileSync(join(dir, name), "utf8").replaceAll("text-visual", `${set}-visual`));
      }
    }
    return loadLibrary(root);
  }
  const RED = "#a31621";
  const BLUE = "#1d4f91";

  test("template-check は、セットのテンプレートをセットのテーマで描画する", async () => {
    const library = setsLibrary();
    const b = await checkTemplate("b-visual", library);
    expect(b.issues).toEqual([]);
    expect(readFileSync(b.output!.html, "utf8")).toContain(RED);
    const a = await checkTemplate("a-visual", library);
    expect(readFileSync(a.output!.html, "utf8")).toContain(BLUE);
    expect(readFileSync(a.output!.html, "utf8")).not.toContain(RED);
  }, TIMEOUT);

  test("セット専用のテーマの theme-check は、そのセットで使うテンプレートだけを描画する", async () => {
    const { issues, output } = await checkTheme("mine", setsLibrary());
    expect(issues).toEqual([]);
    expect(readdirSync(output!.html).sort()).toEqual(["b-visual", "cover"]);
  }, TIMEOUT);

  test("ベースのテーマの theme-check は、ベーステンプレートすべてと、そのテーマを使うセットのテンプレートを描画する", async () => {
    const { issues, output } = await checkTheme("default", setsLibrary());
    expect(issues).toEqual([]);
    expect(readdirSync(output!.html).sort()).toEqual(["a-visual", "cover", "text-visual"]);
  }, TIMEOUT);
});

describe("theme-check", () => {
  const THEME = join(ROOT, "themes/base/default/theme.css");
  const themeIn = (replace: (css: string) => string) => {
    const dir = mkdtempSync(join(tmpdir(), "slide-theme-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, "theme.css");
    writeFileSync(file, replace(readFileSync(THEME, "utf8")));
    return checkThemeFile(file);
  };

  test("標準のテーマは通る", async () => {
    expect(checkThemeFile(THEME)).toEqual([]);
    expect((await checkTheme("default")).issues).toEqual([]);
  }, TIMEOUT);

  test("変数の不足、読めない色、薄すぎる文字色、小さな文字、同梱でないフォントを見つける", () => {
    expect(themeIn((css) => css.replace(/ *--c-border:.*\n/, ""))).toMatchObject([{ path: "--c-border" }]);
    expect(themeIn((css) => css.replace("--c-muted: #5b6b7c", "--c-muted: gray"))).toMatchObject([{ message: expect.stringMatching(/#rrggbb/) }]);
    expect(themeIn((css) => css.replace("--c-muted: #5b6b7c", "--c-muted: #aaaaaa")).map((i) => i.message)).toEqual([
      expect.stringMatching(/--c-muted.*--c-bg.*2\.\d:1/),
      expect.stringMatching(/--c-muted.*--c-surface/),
    ]);
    expect(themeIn((css) => css.replace("--fs-small: 20px", "--fs-small: 18px"))).toMatchObject([{ path: "--fs-small" }]);
    expect(themeIn((css) => css.replace('--font-body: "Noto Sans JP"', '--font-body: "Meiryo"'))).toMatchObject([{ message: expect.stringMatching(/同梱されていません/) }]);
  });

  test("文字サイズを大きくしすぎてどれかのテンプレートがはみ出すと、エラーにする", async () => {
    const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
    onTestFinished(() => {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(ROOT, "build/themes/big"), { recursive: true, force: true });
    });
    mkdirSync(join(root, "themes/custom/big"), { recursive: true });
    cpSync(join(ROOT, "templates"), join(root, "templates"), { recursive: true });
    cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
    writeFileSync(
      join(root, "themes/custom/big/theme.css"),
      readFileSync(THEME, "utf8").replace("--fs-body: 24px", "--fs-body: 40px").replace("--fs-small: 20px", "--fs-small: 36px"),
    );
    const { issues } = await checkTheme("big", loadLibrary(root));
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toMatchObject({ level: "error", message: expect.stringMatching(/はみ出/) });
  }, TIMEOUT);
});
