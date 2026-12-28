import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import nunjucks from "nunjucks";
import { visualFile, type Deck, type DeckPage } from "./deck.ts";
import { embedIcon, embedSvg } from "./embed.ts";
import { escapeHtml, richText } from "./html.ts";
import { deckTheme, resolveFooter, type Library } from "./library.ts";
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

/** gallery の 1 テンプレート分。 */
export interface GallerySection {
  template: Template;
  /** カスタムなら属するセットの ID */
  set?: string;
  /** size が example なら examples.yaml の例（name が見出し） */
  samples: { page: DeckPage; size: "min" | "max" | "example"; name?: string; options: Record<string, string> }[];
}

/** 全テンプレートの見出しと自動生成の例を、ベースとセットごとのまとまりで並べた一覧を作る。deck には samples の全ページを入れておくこと。 */
export function renderGallery(deck: Deck, library: Library, sections: GallerySection[], set?: string): RenderedDeck {
  const renderer = createRenderer(deck, library);
  // ベースを先に、セットは出てきた順に並べる
  const groups = new Map<string, GallerySection[]>();
  for (const section of sections) {
    const key = section.set === undefined ? "base" : `set-${section.set}`;
    groups.set(key, [...(groups.get(key) ?? []), section]);
  }
  const ordered = [...groups].sort(([a], [b]) => Number(b === "base") - Number(a === "base"));
  const groupTitle = (key: string, list: GallerySection[]) => {
    const owner = list[0]!.set;
    if (owner === undefined) return { title: "ベース", note: "" };
    const entry = library.sets.get(owner);
    return {
      title: `セット: ${escapeHtml(entry?.data.name ?? owner)} <code>${escapeHtml(owner)}</code>`,
      note: entry ? `${escapeHtml(entry.data.use_when)}（テーマ: <code>${escapeHtml(entry.data.theme)}</code>）` : "",
    };
  };

  let index = 0;
  const figure = ({ page, size, name, options: values }: GallerySection["samples"][number]) => {
    const label = Object.entries(values).map(([k, v]) => `${k}: ${escapeHtml(v)}`).join(", ");
    const heading = size === "example" ? escapeHtml(name ?? "") : size === "max" ? "上限" : "最少";
    return (
      `<figure class="draft">\n<figcaption><b>${heading}</b><span>${label}</span></figcaption>\n` +
      `<div class="draft-slide">\n${renderer.slide(page, index++, "a")}\n</div>\n</figure>`
    );
  };
  const templateHtml = ({ template: t, samples }: GallerySection) => {
    // ページ番号はテンプレートごとに 1 から振る
    index = 0;
    const options = Object.entries(t.options ?? {}).map(
      ([name, o]) => `<code>${name}</code>: ${o.values.map((v) => (v === o.default ? `<b>${escapeHtml(v)}</b>` : escapeHtml(v))).join(" / ")}`,
    );
    const rows: [string, string][] = [
      ["使うとき", escapeHtml(t.use_when)],
      ...(t.avoid_when ? [["避けるとき", escapeHtml(t.avoid_when)] as [string, string]] : []),
      ["役割", t.roles.map((r) => `<code>${r}</code>`).join(" ")],
      ...(options.length > 0 ? [["options", `${options.join("<br>")}<br>（太字が既定）`] as [string, string]] : []),
    ];
    // 最少の例だけは、開いたときに見せる
    const shown = samples.filter((s) => s.size !== "min");
    const min = samples.filter((s) => s.size === "min");
    return (
      `<section class="gallery-template" id="t-${t.id}">\n<div class="gallery-info">\n` +
      `<h3>${escapeHtml(t.name)} <code>${t.id}</code></h3>\n<dl>\n${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("\n")}\n</dl>\n</div>\n` +
      `<div class="gallery-samples">\n<div class="drafts">\n${shown.map(figure).join("\n")}\n</div>\n` +
      (min.length > 0
        ? `<details class="gallery-min">\n<summary>最少の例（${min.length}）</summary>\n<div class="drafts">\n${min.map(figure).join("\n")}\n</div>\n</details>\n`
        : "") +
      `</div>\n</section>`
    );
  };

  const toc = ordered
    .map(([key, list]) => {
      const { title } = groupTitle(key, list);
      const items = list.map(({ template: t }) => `<li><a href="#t-${t.id}">${escapeHtml(t.name)}</a> <code>${t.id}</code></li>`);
      return `<div class="gallery-toc-group">\n<h2><a href="#g-${key}">${title}</a>（${list.length}）</h2>\n<ol>\n${items.join("\n")}\n</ol>\n</div>`;
    })
    .join("\n");
  const body = ordered.map(([key, list]) => {
    const { title, note } = groupTitle(key, list);
    return (
      `<section class="gallery-group" id="g-${key}">\n<h2>${title}（${list.length}）</h2>\n${note ? `<p>${note}</p>\n` : ""}` +
      `${list.map(templateHtml).join("\n")}\n</section>`
    );
  });
  const head =
    `<header class="gallery-head">\n<h1>テンプレートの一覧</h1>\n<p>${set !== undefined ? `セット: <code>${escapeHtml(set)}</code>（使えるテンプレートだけ）。` : ""}` +
    `テーマ: <code>${escapeHtml(deckTheme(deck.outline.data, library) ?? "")}</code>。` +
    `例は、examples.yaml があればその例、なければ自動生成（【 】は枠の名前。上限は最大の項目数と文字数、最少は必須の項目だけ）。図は仮枠。</p>\n` +
    `<nav class="gallery-toc">\n${toc}\n</nav>\n</header>`;
  const css = ["drafts.css", "gallery.css"].map((name) => readFileSync(join(ROOT, "templates/common", name), "utf8")).join("\n\n");
  return renderer.finish([head, ...body].join("\n\n"), css);
}

function createRenderer(deck: Deck, library: Library) {
  const result: RenderedDeck = { html: "", assets: new Map(), pendingPages: [], missingVisuals: [] };
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(join(ROOT, "templates")), {
    autoescape: true,
    throwOnUndefined: false,
    trimBlocks: true,
    lstripBlocks: true,
  });
  const theme = library.themes.get(deckTheme(deck.outline.data, library)!)!;
  const styles = [readFileSync(theme.file, "utf8"), readFileSync(join(ROOT, "templates/common/slide.css"), "utf8")];
  const used = new Set<string>();
  let visualCount = 0;
  return { result, slide, finish };

  function slide(page: DeckPage, index: number, draftId: string): string {
    const { id } = page.outline;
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
    return `<section class="slide t-${template.id}" data-page="${id}" data-draft="${draftId}">\n${body.trim()}${footer(template, index)}\n</section>`;
  }

  function footer(template: Template, index: number): string {
    const { page_number: number, copyright } = resolveFooter(template);
    const text = deck.outline.data.copyright;
    const items = [
      text !== undefined && copyright !== "none" ? `<span class="copyright at-${copyright}">${escapeHtml(text)}</span>` : "",
      number !== "none" ? `<span class="page-number at-${number}">${index + 1}</span>` : "",
    ].join("");
    return items ? `\n<footer class="slide-footer">${items}</footer>` : "";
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
