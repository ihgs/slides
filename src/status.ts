import { existsSync, readFileSync } from "node:fs";
import { buildPaths, readReport, sha256 } from "./build.ts";
import { visualFile, type Deck, type DeckPage } from "./deck.ts";
import { loadLibrary, type Library } from "./library.ts";
import { renderDeck } from "./render.ts";
import { checkSlots } from "./slots.ts";
import { validateDeck } from "./validate.ts";

export interface Step {
  skill: string;
  name: string;
  done: boolean;
  /** 残っているページの ID。ページ単位でない工程では空 */
  remaining: string[];
}

export interface PageStatus {
  id: string;
  visuals: "approved" | "draft" | "none" | "not_needed";
  drafts: string[];
  selected: string | null;
  /** 採用したドラフトの図。ドラフトが未選択なら undefined */
  svg: { done: number; total: number } | undefined;
}

export interface DeckStatus {
  steps: Step[];
  pages: PageStatus[];
  /** 次に使うスキル。PDF まで終わっていれば null */
  next: string | null;
}

/**
 * 進み具合をファイルの内容から判定する。
 * 工程 7（修正）は終わりを機械的に判定できないので、steps に含めない。
 */
export function deckStatus(deck: Deck, library: Library = loadLibrary()): DeckStatus {
  const pages = deck.pages.map((page) => pageStatus(deck, page, library));
  const pageStep = (skill: string, name: string, isDone: (page: PageStatus) => boolean): Step => {
    const remaining = pages.filter((p) => !isDone(p)).map((p) => p.id);
    return { skill, name, done: remaining.length === 0, remaining };
  };
  const steps: Step[] = [
    { skill: "slide-outline", name: "構成案", done: true, remaining: [] },
    { skill: "slide-review", name: "構成の承認", done: deck.outline.data.status === "approved", remaining: [] },
    pageStep("slide-visuals", "図のイメージ案", (p) => p.visuals === "approved" || p.visuals === "not_needed"),
    pageStep("slide-layout", "ドラフトの選択", (p) => p.selected !== null),
    pageStep("slide-svg", "SVG の生成", (p) => p.svg !== undefined && p.svg.done === p.svg.total),
  ];
  const built = steps.every((s) => s.done) ? buildState(deck, library) : { checked: false, exported: false };
  steps.push(
    { skill: "slide-build", name: "HTML の生成と検査", done: built.checked, remaining: [] },
    { skill: "slide-pdf", name: "PDF 化", done: built.checked && built.exported, remaining: [] },
  );
  const next = steps.find((s) => !s.done)?.skill ?? null;
  return { steps, pages, next: next === "slide-pdf" ? "slide-refine" : next };
}

/** 今の内容で検査と PDF 化が済んでいるか。作り直した HTML と比べるので、後からの変更に気づける。 */
function buildState(deck: Deck, library: Library): { checked: boolean; exported: boolean } {
  const paths = buildPaths(deck.dir, deck.outline.data.id);
  const none = { checked: false, exported: false };
  if (!existsSync(paths.html) || validateDeck(deck.dir, library).some((i) => i.level === "error")) return none;
  const { html } = renderDeck(deck, library);
  if (readFileSync(paths.html, "utf8") !== html) return none;
  const hash = sha256(html);
  const { checked, pdf } = readReport(paths.report);
  return {
    checked: checked?.html === hash && checked.errors === 0,
    exported: pdf?.html === hash && existsSync(paths.pdf),
  };
}

function pageStatus(deck: Deck, page: DeckPage, library: Library): PageStatus {
  const { id, role, selected_draft: selected } = page.outline;
  const draft = page.drafts.get(selected ?? "")?.data;
  const template = draft && library.templates.get(draft.template)?.data;
  let svg: PageStatus["svg"];
  if (draft && template) {
    const refs = new Set(checkSlots(template, draft, page.outline).visuals.map((use) => use.ref));
    const done = [...refs].filter((ref) => {
      const visual = page.visuals?.data.visuals.find((v) => v.id === ref);
      return visual !== undefined && existsSync(visualFile(deck, page, visual));
    });
    svg = { done: done.length, total: refs.size };
  }
  return {
    id,
    visuals: page.visuals?.data.status ?? (role === "content" ? "none" : "not_needed"),
    drafts: page.draftIds,
    selected,
    svg,
  };
}

export function formatStatus(deck: Deck, status: DeckStatus): string {
  const VISUALS = { approved: "承認済み", draft: "未承認", none: "未作成", not_needed: "不要" };
  const lines = [`${deck.outline.data.title}（${deck.outline.data.id}）`, ""];
  for (const step of status.steps) {
    const rest = step.remaining.length > 0 ? `  残り: ${step.remaining.join(", ")}` : "";
    lines.push(`${step.done ? "[x]" : "[ ]"} ${step.name}${rest}`);
  }
  lines.push("", "ページ（図のイメージ案 / ドラフト / SVG）");
  for (const page of status.pages) {
    const drafts = page.drafts.map((id) => (id === page.selected ? `[${id}]` : id)).join(" ") || "なし";
    const svg = page.svg ? `${page.svg.done}/${page.svg.total}` : "-";
    lines.push(`- ${page.id}: ${VISUALS[page.visuals]} / ${drafts} / ${svg}`);
  }
  lines.push("", status.next === null ? "PDF まで完了しています。" : `次: ${status.next}${status.next === "slide-refine" ? "（修正がなければ slide-pdf）" : ""}`);
  return lines.join("\n");
}
