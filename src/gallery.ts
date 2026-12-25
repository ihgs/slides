import { basename, dirname, join } from "node:path";
import { writeHtml } from "./build.ts";
import type { Issue } from "./issues.ts";
import { loadLibrary, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { renderGallery, type GallerySection } from "./render.ts";
import { sampleDeck, samplePages } from "./template-check.ts";

/**
 * ベースとカスタムの全テンプレートを、自動生成の例（上限と最少、options の全組み合わせ）で 1 枚の HTML に並べる。
 * 見比べるためのもので、はみ出しは検査しない。読み込めないテンプレートはエラーにして、残りで一覧を作る。
 */
export function buildGallery(
  theme = "default",
  library: Library = loadLibrary(),
  { outDir = join(ROOT, "build/gallery") }: { outDir?: string } = {},
): { issues: Issue[]; output?: { html: string } } {
  if (!library.themes.has(theme)) {
    const known = [...library.themes.keys()].join(", ");
    return { issues: [{ level: "error", file: join(ROOT, "themes"), message: `テーマ "${theme}" を読み込めません。使えるもの: ${known}` }] };
  }
  const sections: GallerySection[] = [...library.templates.values()].map(({ dir, data }) => ({
    template: data,
    group: basename(dirname(dir)) === "custom" ? "custom" : "base",
    // 上限の例を先に見せる
    samples: samplePages(data, join(dir, "template.yaml"), outDir, `${data.id}--`).sort(
      (a, b) => Number(a.size === "min") - Number(b.size === "min"),
    ),
  }));
  const pages = sections.flatMap((s) => s.samples.map((x) => x.page));
  const deck = sampleDeck({ id: "gallery", title: `テンプレートの一覧（${theme}）`, theme, file: join(ROOT, "templates"), root: outDir }, pages);
  const html = join(outDir, `${theme}.html`);
  writeHtml(html, renderGallery(deck, library, sections));
  return { issues: [...library.issues], output: { html } };
}
