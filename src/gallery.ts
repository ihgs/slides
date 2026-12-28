import { join } from "node:path";
import { writeHtml } from "./build.ts";
import type { Issue } from "./issues.ts";
import { loadLibrary, setTemplates, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { loadExamples } from "./examples.ts";
import { renderGallery, type GallerySection } from "./render.ts";
import { sampleDeck, samplePages } from "./template-check.ts";

/**
 * テンプレートを、自動生成の例（上限と最少、options の全組み合わせ）で 1 枚の HTML に並べる。
 * set を指定すると、そのセットで使えるテンプレートだけを、セットのテーマで並べる。指定しなければベースとカスタムの全テンプレート。
 * 見比べるためのもので、はみ出しは検査しない。読み込めないテンプレートはエラーにして、残りで一覧を作る。
 */
export function buildGallery(
  theme = "default",
  library: Library = loadLibrary(),
  { outDir = join(ROOT, "build/gallery"), set }: { outDir?: string; set?: string } = {},
): { issues: Issue[]; output?: { html: string } } {
  let ids = [...library.templates.keys()];
  if (set !== undefined) {
    const entry = library.sets.get(set);
    if (!entry) {
      const known = [...library.sets.keys()].join(", ") || "なし";
      return { issues: [{ level: "error", file: join(ROOT, "templates/custom"), message: `テンプレートセット "${set}" を読み込めません。使えるもの: ${known}` }] };
    }
    theme = entry.data.theme;
    ids = setTemplates(set, library);
  }
  if (!library.themes.has(theme)) {
    const known = [...library.themes.keys()].join(", ");
    return { issues: [{ level: "error", file: join(ROOT, "themes"), message: `テーマ "${theme}" を読み込めません。使えるもの: ${known}` }] };
  }
  const issues = [...library.issues];
  const sections: GallerySection[] = ids.map((id) => {
    const { dir, data, set: owner } = library.templates.get(id)!;
    // examples.yaml があれば書いた例を、なければ（または誤りがあれば）自動生成の例を使う
    const examples = loadExamples(dir, data, outDir, `${data.id}--`);
    issues.push(...examples.issues);
    return {
      template: data,
      ...(owner !== undefined && { set: owner }),
      samples:
        examples.samples ??
        // 上限の例を先に見せる
        samplePages(data, join(dir, "template.yaml"), outDir, `${data.id}--`, { labels: true }).sort(
          (a, b) => Number(a.size === "min") - Number(b.size === "min"),
        ),
    };
  });
  const pages = sections.flatMap((s) => s.samples.map((x) => x.page));
  const title = set !== undefined ? `テンプレートの一覧（セット ${set}）` : `テンプレートの一覧（${theme}）`;
  const deck = sampleDeck(
    { id: "gallery", title, theme, file: join(ROOT, "templates"), root: outDir, copyright: "© 2026 Example Inc." },
    pages,
  );
  const html = join(outDir, set !== undefined ? `set-${set}.html` : `${theme}.html`);
  writeHtml(html, renderGallery(deck, library, sections, set));
  return { issues, output: { html } };
}
