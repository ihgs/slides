import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { expect, onTestFinished, test } from "vitest";
import { buildGallery } from "../src/gallery.ts";
import { loadLibrary } from "../src/library.ts";
import { ROOT } from "../src/paths.ts";
import { MY_EXAMPLES, writeSet } from "./helpers.ts";

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** ベースに、text-visual を複製したカスタムテンプレート my-visual を足したライブラリ */
function libraryWithCustom(examples?: string): ReturnType<typeof loadLibrary> {
  const root = tempDir("slide-gallery-lib-");
  cpSync(join(ROOT, "templates/base"), join(root, "templates/base"), { recursive: true });
  cpSync(join(ROOT, "themes/base"), join(root, "themes/base"), { recursive: true });
  const dir = join(writeSet(root, "my-set", { theme: "red", base: "[cover, bullets]" }), "my-visual");
  cpSync(join(ROOT, "templates/base/text-visual"), dir, { recursive: true });
  for (const name of readdirSync(dir)) {
    writeFileSync(join(dir, name), readFileSync(join(dir, name), "utf8").replaceAll("text-visual", "my-visual"));
  }
  rmSync(join(dir, "examples.yaml"), { force: true });
  if (examples !== undefined) writeFileSync(join(dir, "examples.yaml"), examples);
  return loadLibrary(root);
}

/** テンプレートごとの例の数（examples.yaml があればその数、なければ上限と最少 × options の全組み合わせ） */
function sampleCount(library: ReturnType<typeof loadLibrary>): number {
  return [...library.templates.values()].reduce((sum, { dir, data }) => {
    const file = join(dir, "examples.yaml");
    if (existsSync(file)) return sum + (parse(readFileSync(file, "utf8")) as { examples: unknown[] }).examples.length;
    return sum + 2 * Object.values(data.options ?? {}).reduce((n, o) => n * o.values.length, 1);
  }, 0);
}

test("全テンプレートの見出しと、上限と最少の例を 1 枚の HTML に並べる", () => {
  const library = libraryWithCustom();
  const outDir = tempDir("slide-gallery-out-");
  const { issues, output } = buildGallery("default", library, { outDir });
  expect(issues).toEqual([]);
  expect(output?.html).toBe(join(outDir, "default.html"));
  const html = readFileSync(output!.html, "utf8");

  for (const [id, { data }] of library.templates) {
    expect(html).toContain(`id="t-${id}"`);
    expect(html).toContain(`href="#t-${id}"`);
    expect(html).toContain(data.use_when);
  }
  expect(html.match(/<section class="slide /g)).toHaveLength(sampleCount(library));
  // ベースとセットごとのまとまりに分け、目次も同じまとまりにする
  expect([...html.matchAll(/<section class="gallery-group" id="(g-[\w-]+)"/g)].map((m) => m[1])).toEqual(["g-base", "g-set-my-set"]);
  expect([...html.matchAll(/<a href="#(g-[\w-]+)">/g)].map((m) => m[1])).toEqual(["g-base", "g-set-my-set"]);
  expect(html).toMatch(/id="g-set-my-set"[\s\S]*?<code>my-set<\/code>[\s\S]*?id="t-my-visual"/);
  // 例の文章には枠の名前を入れ、最少の例は開いたときだけ見せる
  expect(html).toContain("【ｔｉｔｌｅ】");
  expect(html).toContain("【ｐｏｉｎｔｓ［１］．ｔｅｘｔ】");
  expect(html).toMatch(/<details class="gallery-min">\s*<summary>最少の例/);
  expect(html).toContain("© 2026 Example Inc.");
  expect(html).toContain("上限");
  expect(html).toContain("最少");
  expect(html).toContain("visual-placeholder");
  expect(existsSync(join(outDir, "fonts/fonts.css"))).toBe(true);
});

test("同じ入力からは同じ HTML になる", () => {
  const library = loadLibrary();
  const a = tempDir("slide-gallery-a-");
  const b = tempDir("slide-gallery-b-");
  buildGallery("default", library, { outDir: a });
  buildGallery("default", library, { outDir: b });
  expect(readFileSync(join(a, "default.html"), "utf8")).toBe(readFileSync(join(b, "default.html"), "utf8"));
});

test("指定したテーマの CSS で描画する", () => {
  const outDir = tempDir("slide-gallery-red-");
  const { output } = buildGallery("red", loadLibrary(), { outDir });
  const html = readFileSync(output!.html, "utf8");
  expect(html).toContain(readFileSync(join(ROOT, "themes/base/red/theme.css"), "utf8").trim());
});

test("存在しないテーマは、使えるテーマを示すエラーにする", () => {
  const { issues, output } = buildGallery("nope", loadLibrary(), { outDir: tempDir("slide-gallery-x-") });
  expect(output).toBeUndefined();
  expect(issues[0]?.message).toMatch(/"nope".*default/);
});

test("セットを指定すると、そのセットで使えるテンプレートだけを、セットのテーマで並べる", () => {
  const library = libraryWithCustom();
  const outDir = tempDir("slide-gallery-set-");
  const { issues, output } = buildGallery("default", library, { outDir, set: "my-set" });
  expect(issues).toEqual([]);
  expect(output?.html).toBe(join(outDir, "set-my-set.html"));
  const html = readFileSync(output!.html, "utf8");
  expect([...html.matchAll(/<section class="gallery-template" id="t-([\w-]+)"/g)].map((m) => m[1])).toEqual([
    "cover",
    "bullets",
    "my-visual",
  ]);
  expect(html).toContain(readFileSync(join(ROOT, "themes/base/red/theme.css"), "utf8").trim());
  expect(html).toContain("セット: <code>my-set</code>");
});

test("存在しないセットは、使えるセットを示すエラーにする", () => {
  const { issues, output } = buildGallery("default", libraryWithCustom(), { outDir: tempDir("slide-gallery-y-"), set: "nope" });
  expect(output).toBeUndefined();
  expect(issues[0]?.message).toMatch(/"nope".*my-set/);
});

test("examples.yaml があるテンプレートは、書いた例を書いた順に並べる", () => {
  const library = libraryWithCustom(MY_EXAMPLES);
  const { issues, output } = buildGallery("default", library, { outDir: tempDir("slide-gallery-ex-") });
  expect(issues).toEqual([]);
  const html = readFileSync(output!.html, "utf8");
  const section = html.slice(html.indexOf('id="t-my-visual"'));
  expect([...section.matchAll(/<figcaption><b>([^<]+)<\/b>/g)].map((m) => m[1])).toEqual(["よくある使い方", "要点 1 つ"]);
  expect(section).not.toContain("gallery-min");
  expect(section).toContain("照合は週 1 回の手作業");
});

test("examples.yaml に誤りがあれば、エラーを出して自動生成の例にする", () => {
  const library = libraryWithCustom(MY_EXAMPLES.replace("title: 在庫照合の現状", `title: ${"あ".repeat(40)}`));
  const { issues, output } = buildGallery("default", library, { outDir: tempDir("slide-gallery-ex2-") });
  expect(issues).toMatchObject([{ level: "error", path: "examples[0].slots.title" }]);
  const section = readFileSync(output!.html, "utf8").split('id="t-my-visual"')[1]!;
  expect(section).toContain("<b>上限</b>");
});
