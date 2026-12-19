import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import nunjucks from "nunjucks";
import { visualFile, type Deck, type DeckPage } from "./deck.ts";
import { embedIcon, embedSvg } from "./embed.ts";
import { escapeHtml, richText } from "./html.ts";
import type { Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import type { Draft, OutlinePage, SlotDef, Template } from "./types.ts";

export interface RenderedDeck {
  html: string;
  /** build/ からの相対パス → 複製元 */
  assets: Map<string, string>;
  /** ドラフトが未選択のページ */
  pendingPages: string[];
  /** SVG が未作成の図（ページ ID/図の ID） */
  missingVisuals: string[];
}

type Safe = nunjucks.runtime.SafeString;
const safe = (html: string): Safe => new nunjucks.runtime.SafeString(html);

/** 採用したドラフトを並べたスライドを作る。検証でエラーのないデッキを渡すこと。同じ入力からは同じ結果になる。 */
export function renderDeck(deck: Deck, library: Library, only?: string): RenderedDeck {
  const renderer = createRenderer(deck, library);
  const slides = deck.pages.flatMap((page, i) => {
    const { id, title, selected_draft: selected } = page.outline;
    if (only !== undefined && id !== only) return [];
    if (selected !== null) return renderer.slide(page, i, selected);
    renderer.result.pendingPages.push(id);
    return (
      `<section class="slide slide-pending" data-page="${id}">\n<h1 class="title">${richText(title)}</h1>\n` +
      `<p class="lead">ドラフトが選ばれていません</p>\n</section>`
    );
  });
  return renderer.finish(slides.join("\n\n"));
}

/** 全ページの全ドラフトを並べて比べるページを作る。 */
export function renderDrafts(deck: Deck, library: Library, only?: string): RenderedDeck {
  const renderer = createRenderer(deck, library);
  const pages = deck.pages.flatMap((page, i) => {
    if (only !== undefined && page.outline.id !== only) return [];
    const { title, message, selected_draft: selected } = page.outline;
    const drafts = [...page.drafts].map(([id, { data }]) => {
      const mark = id === selected ? '<span class="selected">採用</span>' : "";
      return (
        `<figure class="draft">\n<figcaption><b>案 ${id}</b>${mark}<span>${escapeHtml(data.concept)}</span><code>${data.template}</code></figcaption>\n` +
        `<div class="draft-slide">\n${renderer.slide(page, i, id)}\n</div>\n</figure>`
      );
    });
    return (
      `<section class="draft-page">\n<h2>${i + 1}. ${richText(title)}</h2>\n<p>${richText(message)}</p>\n` +
      `<div class="drafts">\n${drafts.join("\n") || "<p>ドラフトはまだありません</p>"}\n</div>\n</section>`
    );
  });
  return renderer.finish(pages.join("\n\n"), readFileSync(join(ROOT, "templates/common/drafts.css"), "utf8"));
}

function createRenderer(deck: Deck, library: Library) {
  const result: RenderedDeck = { html: "", assets: new Map(), pendingPages: [], missingVisuals: [] };
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(join(ROOT, "templates")), {
    autoescape: true,
    throwOnUndefined: false,
    trimBlocks: true,
    lstripBlocks: true,
  });
  const theme = library.themes.get(deck.outline.data.theme)!;
  const styles = [readFileSync(theme.file, "utf8"), readFileSync(join(ROOT, "templates/common/slide.css"), "utf8")];
  const used = new Set<string>();
  let visualCount = 0;
  return { result, slide, finish };

  function slide(page: DeckPage, index: number, draftId: string): string {
    const { id, role } = page.outline;
    const draft = page.drafts.get(draftId)!.data;
    const { dir, data: template } = library.templates.get(draft.template)!;
    if (!used.has(template.id)) {
      used.add(template.id);
      styles.push(readFileSync(join(dir, "style.css"), "utf8"));
    }
    const body = env.renderString(readFileSync(join(dir, "template.html"), "utf8"), {
      slots: convertFields(template.slots, resolveSlots(template, draft, page.outline), page),
      options: resolveOptions(template, draft),
    });
    const number = role === "cover" ? "" : `\n<span class="page-number">${index + 1}</span>`;
    return `<section class="slide t-${template.id}" data-page="${id}" data-draft="${draftId}">\n${body.trim()}${number}\n</section>`;
  }

  function finish(body: string, extraCss?: string): RenderedDeck {
    const css = extraCss === undefined ? styles : [...styles, extraCss];
    result.html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(deck.outline.data.title)}</title>
<link rel="stylesheet" href="fonts/fonts.css">
<style>
${css.map((s) => s.trim()).join("\n\n")}
</style>
</head>
<body>
${body}
</body>
</html>
`;
    return result;
  }

  function convertFields(
    defs: Record<string, SlotDef>,
    values: Record<string, unknown>,
    page: DeckPage,
  ): Record<string, unknown> {
    return Object.fromEntries(Object.entries(defs).map(([name, def]) => [name, convert(def, values[name], page)]));
  }

  /** スロットの値を、テンプレートにそのまま埋め込める形にする。 */
  function convert(def: SlotDef, value: unknown, page: DeckPage): unknown {
    if (value === undefined || value === null) return null;
    switch (def.type) {
      case "text":
        return safe(richText(value as string));
      case "icon":
        return safe(embedIcon(value as string));
      case "visual":
        return safe(visualHtml((value as { ref: string }).ref, page));
      case "group":
        return convertFields(def.fields, value as Record<string, unknown>, page);
      case "items":
        return (value as Record<string, unknown>[]).map((item) => convertFields(def.fields, item, page));
      case "table": {
        const { columns, rows } = value as { columns: string[]; rows: string[][] };
        const cells = (row: string[]) => row.map((cell) => safe(richText(cell)));
        return { columns: cells(columns), rows: rows.map(cells) };
      }
    }
  }

  function visualHtml(ref: string, page: DeckPage): string {
    const visual = page.visuals!.data.visuals.find((v) => v.id === ref)!;
    const file = visualFile(deck, page, visual);
    if (visual.kind === "image") {
      // 画像の差し替えが HTML の違いとして現れるよう、内容のハッシュを名前に入れる
      const hash = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
      const name = `assets/${hash}-${basename(file)}`;
      result.assets.set(name, file);
      return `<div class="visual"><img src="${escapeHtml(encodeURI(name))}" alt="${escapeHtml(visual.alt)}"></div>`;
    }
    if (!existsSync(file)) {
      result.missingVisuals.push(`${page.outline.id}/${ref}`);
      return `<div class="visual visual-placeholder"><b>図: ${escapeHtml(visual.alt)}</b><p>${escapeHtml(visual.description.trim())}</p></div>`;
    }
    return `<div class="visual">${embedSvg(readFileSync(file, "utf8"), visual.alt, `v${++visualCount}-`)}</div>`;
  }
}

/** 省略されたスロットに outline.yaml の値を入れる。null は「表示しない」の意味なのでそのまま残す。 */
function resolveSlots(template: Template, draft: Draft, page: OutlinePage): Record<string, unknown> {
  const slots = { ...draft.slots };
  for (const [name, def] of Object.entries(template.slots)) {
    if (slots[name] === undefined && def.type === "text" && def.default_from) slots[name] = page[def.default_from];
  }
  return slots;
}

function resolveOptions(template: Template, draft: Draft): Record<string, string> {
  return Object.fromEntries(
    Object.entries(template.options ?? {}).map(([name, option]) => [name, draft.options?.[name] ?? option.default]),
  );
}
