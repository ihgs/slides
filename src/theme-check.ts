import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Issue } from "./issues.ts";
import { loadLibrary, themeTemplates, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { checkTemplate } from "./template-check.ts";

const COLORS = [
  "--c-bg", "--c-surface", "--c-text", "--c-muted", "--c-border",
  "--c-primary", "--c-on-primary", "--c-accent", "--c-positive", "--c-negative",
];
const FONTS = ["--font-body", "--font-heading", "--font-mono"];
const SIZES = ["--fs-display", "--fs-title", "--fs-lead", "--fs-body", "--fs-small", "--fs-caption"];
const SPACES = ["--sp-1", "--sp-2", "--sp-3", "--sp-4", "--sp-5", "--sp-6", "--slide-pad", "--radius"];
/** 本文の文字サイズの下限（--fs-small）と、注記の下限 */
const MIN_BODY = 20;
const MIN_CAPTION = 14;
const MIN_CONTRAST = 4.5;
/** 同梱のフォント。ほかのフォントは、ファイルを用意するまで使えない */
const BUNDLED_FONT = "Noto Sans JP";

/** 文字色と背景色の組。テンプレートが実際に重ねて使うもの */
const PAIRS: [text: string, background: string][] = [
  ["--c-text", "--c-bg"],
  ["--c-text", "--c-surface"],
  ["--c-muted", "--c-bg"],
  ["--c-muted", "--c-surface"],
  ["--c-primary", "--c-bg"],
  ["--c-primary", "--c-surface"],
  ["--c-on-primary", "--c-primary"],
  ["--c-accent", "--c-bg"],
  ["--c-positive", "--c-bg"],
  ["--c-negative", "--c-bg"],
];

export function readThemeVariables(css: string): Map<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  return new Map([...root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** 変数の過不足、色のコントラスト、文字サイズを調べる。描画は含まない。 */
export function checkThemeFile(file: string): Issue[] {
  const issues: Issue[] = [];
  const error = (path: string, message: string) => issues.push({ level: "error", file, path, message });
  const variables = readThemeVariables(readFileSync(file, "utf8"));

  for (const name of [...COLORS, ...FONTS, ...SIZES, ...SPACES]) {
    if (!variables.has(name)) error(name, `変数 ${name} がありません。:root の中に追加してください（docs/templates.md の「テーマ」を参照）。`);
  }
  const hex = (name: string) => {
    const value = variables.get(name);
    return value !== undefined && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
  };
  for (const name of COLORS) {
    if (variables.has(name) && !hex(name)) error(name, `${name}: "${variables.get(name)}" は #rrggbb の形で書いてください（コントラストを検査するため）。`);
  }
  for (const [text, background] of PAIRS) {
    const [a, b] = [hex(text), hex(background)];
    if (!a || !b) continue;
    const ratio = contrastRatio(a, b);
    if (ratio < MIN_CONTRAST) {
      error(text, `${text}（${a}）と ${background}（${b}）のコントラスト比が ${ratio.toFixed(1)}:1 です。${MIN_CONTRAST}:1 以上になるよう、文字色を濃く（または背景を薄く）してください。`);
    }
  }
  for (const name of SIZES) {
    const value = variables.get(name);
    if (value === undefined) continue;
    const px = /^(\d*\.?\d+)px$/.exec(value)?.[1];
    if (px === undefined) {
      error(name, `${name}: "${value}" は、px の数値で書いてください。`);
      continue;
    }
    const min = name === "--fs-caption" ? MIN_CAPTION : MIN_BODY;
    if (Number(px) < min) error(name, `${name} は ${min}px 以上にしてください（${px}px）。`);
  }
  for (const name of FONTS) {
    const value = variables.get(name);
    if (value !== undefined && !value.includes(BUNDLED_FONT)) {
      error(name, `${name}: ${value} のフォントは同梱されていません。"${BUNDLED_FONT}" にしてください。ほかのフォントを使うには、フォントファイルの追加が必要です。`);
    }
  }
  return issues;
}

/**
 * テーマを検査し、そのテーマで使われうるテンプレート（themeTemplates）を最少と上限の内容でそのテーマで描画して、はみ出しを調べる。
 * 文字サイズや余白が大きすぎると、テンプレートが枠に収まらなくなるため。
 */
export async function checkTheme(
  id: string,
  library: Library = loadLibrary(),
): Promise<{ issues: Issue[]; output?: { html: string; screenshots: string } }> {
  const entry = library.themes.get(id);
  if (!entry) {
    const known = [...library.themes.keys()].join(", ");
    return { issues: [{ level: "error", file: join(ROOT, "themes"), message: `テーマ "${id}" を読み込めません。使えるもの: ${known}` }] };
  }
  const issues = checkThemeFile(entry.file);
  if (issues.length > 0) return { issues };

  const dir = join(ROOT, "build/themes", id);
  rmSync(dir, { recursive: true, force: true });
  for (const template of themeTemplates(id, library)) {
    const result = await checkTemplate(template, library, { theme: id, outDir: join(dir, template) });
    for (const issue of result.issues.filter((i) => i.level === "error")) {
      issues.push({ level: "error", file: entry.file, path: `${template} ${issue.path ?? ""}`.trim(), message: issue.message });
    }
  }
  return { issues, output: { html: dir, screenshots: dir } };
}
