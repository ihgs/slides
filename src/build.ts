import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkLayout } from "./check.ts";
import { loadDeck, type Deck } from "./deck.ts";
import type { Issue } from "./issues.ts";
import { loadLibrary } from "./library.ts";
import { ROOT } from "./paths.ts";
import { htmlToPdf } from "./pdf.ts";
import { renderDeck, type RenderedDeck } from "./render.ts";
import { validateDeck } from "./validate.ts";

/** build/report.json。どの HTML を検査、PDF 化したかをハッシュで記録する。 */
export interface BuildReport {
  checked?: { html: string; errors: number };
  pdf?: { html: string };
}

export interface BuildResult {
  issues: Issue[];
  /** 検証でエラーがあれば undefined */
  output?: { deck: Deck; rendered: RenderedDeck; html: string; screenshots: string };
}

export function buildPaths(deckDir: string, deckId: string) {
  const dir = join(deckDir, "build");
  return {
    dir,
    html: join(dir, "index.html"),
    screenshots: join(dir, "screenshots"),
    report: join(dir, "report.json"),
    pdf: join(dir, `${deckId}.pdf`),
  };
}

export function buildDeck(dir: string): BuildResult {
  const library = loadLibrary();
  const issues = validateDeck(dir, library);
  const { deck } = loadDeck(dir);
  if (!deck || issues.some((i) => i.level === "error")) return { issues };

  const rendered = renderDeck(deck, library);
  const paths = buildPaths(dir, deck.outline.data.id);
  // 前回の画像が残らないようにする
  rmSync(join(paths.dir, "assets"), { recursive: true, force: true });
  copyAll(rendered.assets, paths.dir);
  const fonts = join(ROOT, "themes/fonts");
  copyAll(new Map(readdirSync(fonts).map((name) => [`fonts/${name}`, join(fonts, name)])), paths.dir);
  writeFileSync(paths.html, rendered.html);
  return { issues, output: { deck, rendered, html: paths.html, screenshots: paths.screenshots } };
}

/** ビルドし、描画結果のはみ出しを調べ、スクリーンショットを撮る。 */
export async function checkDeck(dir: string): Promise<BuildResult> {
  const result = buildDeck(dir);
  if (!result.output) return result;
  const { deck, rendered, html, screenshots } = result.output;
  rmSync(screenshots, { recursive: true, force: true });
  mkdirSync(screenshots, { recursive: true });
  const found = await checkLayout(html, deck, screenshots);
  updateReport(buildPaths(dir, deck.outline.data.id).report, {
    checked: { html: sha256(rendered.html), errors: found.filter((i) => i.level === "error").length },
  });
  return { ...result, issues: [...result.issues, ...found] };
}

/** ビルドと検査を行い、問題がなければ PDF にする。 */
export async function exportPdf(dir: string): Promise<BuildResult & { pdf?: string }> {
  const result = await checkDeck(dir);
  if (!result.output) return result;
  const { deck, rendered, html } = result.output;
  const issues = [...result.issues];
  for (const id of rendered.pendingPages) {
    issues.push({ level: "error", file: deck.outline.file, message: `ページ "${id}" のドラフトが選ばれていません。selected_draft を決めてください。` });
  }
  for (const id of rendered.missingVisuals) {
    issues.push({ level: "error", file: deck.outline.file, message: `図 "${id}" の SVG がありません。作成してください。` });
  }
  if (issues.some((i) => i.level === "error")) return { ...result, issues };

  const paths = buildPaths(dir, deck.outline.data.id);
  await htmlToPdf(html, paths.pdf);
  updateReport(paths.report, { pdf: { html: sha256(rendered.html) } });
  return { ...result, issues, pdf: paths.pdf };
}

export function readReport(file: string): BuildReport {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as BuildReport) : {};
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function updateReport(file: string, change: BuildReport): void {
  writeFileSync(file, `${JSON.stringify({ ...readReport(file), ...change }, null, 2)}\n`);
}

function copyAll(files: Map<string, string>, outDir: string): void {
  for (const [name, source] of files) {
    const target = join(outDir, name);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}
