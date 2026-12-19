import { existsSync } from "node:fs";
import { visualFile, type Deck, type DeckPage } from "./deck.ts";
import { loadLibrary, type Library } from "./library.ts";
import { checkSlots } from "./slots.ts";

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
  /** 次に使うスキル */
  next: string;
}

/** 工程 1〜5 の進み具合を、ファイルの内容から判定する。 */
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
  return { steps, pages, next: steps.find((s) => !s.done)?.skill ?? "slide-build" };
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
  status.steps.forEach((step, i) => {
    const rest = step.remaining.length > 0 ? `  残り: ${step.remaining.join(", ")}` : "";
    lines.push(`${step.done ? "[x]" : "[ ]"} ${i + 1}. ${step.name}${rest}`);
  });
  lines.push("", "ページ（図のイメージ案 / ドラフト / SVG）");
  for (const page of status.pages) {
    const drafts = page.drafts.map((id) => (id === page.selected ? `[${id}]` : id)).join(" ") || "なし";
    const svg = page.svg ? `${page.svg.done}/${page.svg.total}` : "-";
    lines.push(`- ${page.id}: ${VISUALS[page.visuals]} / ${drafts} / ${svg}`);
  }
  lines.push("", `次: ${status.next}`);
  return lines.join("\n");
}
