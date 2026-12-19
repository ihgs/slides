import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { checkLayout, type Finding } from "./check.ts";
import { loadDeck, type Deck } from "./deck.ts";
import type { Issue } from "./issues.ts";
import { loadLibrary, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { htmlToPdf } from "./pdf.ts";
import { renderDeck, renderDrafts, type RenderedDeck } from "./render.ts";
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

export function buildPaths(deckDir: string, deckId: string, page?: string) {
  const dir = page === undefined ? join(deckDir, "build") : join(deckDir, "build/pages", page);
  return {
    dir,
    html: join(dir, "index.html"),
    screenshots: join(dir, "screenshots"),
    draftsHtml: join(dir, "drafts.html"),
    draftsScreenshots: join(dir, "screenshots-drafts"),
    report: join(dir, "report.json"),
    pdf: join(dir, `${deckId}.pdf`),
  };
}

export interface BuildOptions {
  /** 採用した案だけでなく、全ドラフトを比較用に並べる */
  drafts?: boolean;
  /** このページだけを、build/pages/<page>/ に出力する。ほかのページのエラーは無視する */
  page?: string;
  /** 既定（このリポジトリのテンプレートとテーマ）以外を使うとき */
  library?: Library;
}

export function buildDeck(dir: string, { drafts = false, page, library = loadLibrary() }: BuildOptions = {}): BuildResult {
  let issues = validateDeck(dir, library);
  const { deck } = loadDeck(dir);
  if (deck && page !== undefined) {
    const target = deck.pages.find((p) => p.outline.id === page);
    if (!target) {
      const ids = deck.pages.map((p) => p.outline.id).join(", ");
      return { issues: [{ level: "error", file: deck.outline.file, message: `ページ "${page}" はありません。使えるもの: ${ids}` }] };
    }
    const others = join(dir, "pages") + sep;
    issues = issues.filter((i) =>
      i.file.startsWith(others) ? i.file.startsWith(target.dir + sep) : i.level === "error",
    );
  }
  if (!deck || issues.some((i) => i.level === "error")) return { issues };

  const rendered = drafts ? renderDrafts(deck, library, page) : renderDeck(deck, library, page);
  const paths = buildPaths(dir, deck.outline.data.id, page);
  const html = drafts ? paths.draftsHtml : paths.html;
  writeHtml(html, rendered);
  return { issues, output: { deck, rendered, html, screenshots: drafts ? paths.draftsScreenshots : paths.screenshots } };
}

/** HTML と、それが参照するフォントと画像を書き出す。 */
export function writeHtml(file: string, rendered: RenderedDeck): void {
  const fonts = join(ROOT, "themes/fonts");
  copyAll(rendered.assets, dirname(file));
  copyAll(new Map(readdirSync(fonts).map((name) => [`fonts/${name}`, join(fonts, name)])), dirname(file));
  writeFileSync(file, rendered.html);
}

/** ビルドし、描画結果のはみ出しを調べ、スクリーンショットを撮る。 */
export async function checkDeck(dir: string, options: BuildOptions = {}): Promise<BuildResult> {
  const result = buildDeck(dir, options);
  if (!result.output) return result;
  const { deck, rendered, html, screenshots } = result.output;
  emptyDir(screenshots);
  const findings = await checkLayout(html, screenshots, ({ index, page, draft }) =>
    options.drafts ? `${page}-${draft}` : options.page !== undefined ? page : `${String(index + 1).padStart(2, "0")}-${page}`,
  );
  const found = findings.map((f): Issue => ({ level: f.level, file: draftFile(deck, f), message: f.problem }));
  if (options.drafts || options.page !== undefined) return { ...result, issues: [...result.issues, ...found] };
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

function draftFile(deck: Deck, { page, draft }: Finding): string {
  return deck.pages.find((p) => p.outline.id === page)?.drafts.get(draft)?.file ?? deck.outline.file;
}

export function emptyDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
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
