import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { withPage } from "./browser.ts";
import { emptyDir, writeHtml } from "./build.ts";
import { checkLayout } from "./check.ts";
import type { Deck, DeckPage } from "./deck.ts";
import type { Issue } from "./issues.ts";
import { COPYRIGHT_MAX_CHARS, loadLibrary, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { renderDeck } from "./render.ts";
import type { SlotDef, Template, Visual } from "./types.ts";
import type { YamlFile } from "./yaml-file.ts";

type Size = "min" | "max";

const FILLER =
  "在庫の照合を手作業で行うと確認に時間がかかり、差異に気づくのが遅れてしまうため、" +
  "全拠点が同じデータを使い、入出庫のたびに自動で照合する仕組みへ段階的に切り替えることを提案する。";

/** テンプレートの定義から最少と上限の例を作り、options の全組み合わせで描画して検査する。 */
export async function checkTemplate(
  id: string,
  library: Library = loadLibrary(),
  { theme = "default", outDir = join(ROOT, "build/templates", id) }: { theme?: string; outDir?: string } = {},
): Promise<{ issues: Issue[]; output?: { html: string; screenshots: string } }> {
  const entry = library.templates.get(id);
  if (!entry) {
    const known = [...library.templates.keys()].join(", ");
    const issues = library.issues.length > 0 ? [...library.issues] : [];
    issues.push({ level: "error", file: join(ROOT, "templates"), message: `テンプレート "${id}" を読み込めません。使えるもの: ${known}` });
    return { issues };
  }
  const file = join(entry.dir, "template.yaml");
  const dir = outDir;
  const pages = samplePages(entry.data, file, dir).map((s) => s.page);
  const deck = sampleDeck({ id: entry.data.id, title: entry.data.name, theme, file, root: dir }, pages);
  const html = join(dir, "index.html");
  const screenshots = join(dir, "screenshots");
  mkdirSync(dir, { recursive: true });
  emptyDir(screenshots);
  writeHtml(html, renderDeck(deck, library));

  const findings = await checkLayout(html, screenshots, ({ page }) => page);
  const issues = findings.map((f): Issue => ({ level: f.level, file, path: f.page, message: f.problem }));
  issues.push(...(await checkVisualSizes(html, entry.data, file)));
  return { issues, output: { html, screenshots } };
}

/** 自動生成した例の 1 ページ分。gallery でも使う。 */
export interface Sample {
  page: DeckPage;
  size: Size;
  options: Record<string, string>;
}

/** テンプレートの定義から、上限と最少の例を options の全組み合わせで作る。ページ ID には prefix を付ける。 */
export function samplePages(template: Template, file: string, root: string, prefix = ""): Sample[] {
  const yaml = <T>(data: T): YamlFile<T> => ({ file, data, issue: (level, _path, message) => ({ level, file, message }) });
  const combinations = Object.entries(template.options ?? {}).reduce<Record<string, string>[]>(
    (all, [name, { values }]) => all.flatMap((base) => values.map((value) => ({ ...base, [name]: value }))),
    [{}],
  );
  return (["min", "max"] as const).flatMap((size) =>
    combinations.map((options): Sample => {
      const id = prefix + [size, ...Object.entries(options).map((o) => o.join("-"))].join("-");
      const visuals: Visual[] = [];
      const draft = {
        version: 1 as const,
        page: id,
        concept: id,
        template: template.id,
        options,
        slots: sampleFields(template.slots, size, visuals),
      };
      const page: DeckPage = {
        dir: join(root, "pages", id),
        outline: { id, role: template.roles[0]!, title: "題", message: "文", summary: "文", selected_draft: "a" },
        visualsFile: file,
        visuals: yaml({ version: 1 as const, page: id, status: "approved" as const, decision: "検査用", visuals }),
        drafts: new Map([["a", yaml(draft)]]),
        draftIds: ["a"],
      };
      return { page, size, options };
    }),
  );
}

/** 例のページを並べた検査用のデッキを作る。 */
export function sampleDeck(
  { id, title, theme, file, root }: { id: string; title: string; theme: string; file: string; root: string },
  pages: DeckPage[],
): Deck {
  const yaml = <T>(data: T): YamlFile<T> => ({ file, data, issue: (level, _path, message) => ({ level, file, message }) });
  return {
    dir: root,
    outline: yaml({
      version: 1 as const,
      id,
      title,
      summary: "検査用",
      audience: "検査用",
      goal: "検査用",
      theme,
      copyright: `© ${filler(COPYRIGHT_MAX_CHARS - 1)}`,
      status: "approved" as const,
      pages: pages.map((p) => p.outline),
    }),
    pages,
  };
}

function sampleFields(defs: Record<string, SlotDef>, size: Size, visuals: Visual[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(defs).map(([name, def]) => [name, sample(def, size, visuals)]));
}

function sample(def: SlotDef, size: Size, visuals: Visual[]): unknown {
  if (size === "min" && !def.required) return null;
  switch (def.type) {
    case "text":
      return filler(size === "min" ? Math.min(2, def.max_chars) : def.max_chars);
    case "items":
      return Array.from({ length: size === "min" ? def.min_items : def.max_items }, () =>
        sampleFields(def.fields, size, visuals),
      );
    case "group":
      return sampleFields(def.fields, size, visuals);
    case "icon":
      return "box";
    case "visual": {
      const id = `visual-${visuals.length + 1}`;
      visuals.push({
        id,
        kind: "diagram",
        purpose: "検査用",
        description: `${def.width}×${def.height}`,
        aspect: "landscape",
        alt: "図の枠",
      });
      return { ref: id };
    }
    case "table": {
      const cell = filler(size === "min" ? 2 : def.max_cell_chars);
      const row = Array.from({ length: size === "min" ? 1 : def.max_columns }, () => cell);
      return { columns: row, rows: Array.from({ length: size === "min" ? 1 : def.max_rows }, () => row) };
    }
  }
}

function filler(length: number): string {
  return FILLER.repeat(Math.ceil(length / FILLER.length)).slice(0, length);
}

/** 図の枠が、宣言した大きさで描画されているかを調べる。SVG の viewBox はこの宣言に合わせて描かれるため。 */
async function checkVisualSizes(html: string, template: Template, file: string): Promise<Issue[]> {
  const declared = [...visualDefs(template.slots)];
  if (declared.length === 0) return [];
  const boxes = await withPage(html, (page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".visual")].map((el) => ({
        page: el.closest<HTMLElement>(".slide")!.dataset["page"]!,
        width: el.offsetWidth,
        height: el.offsetHeight,
      })),
    ),
  );
  return boxes
    .filter((box) => !declared.some((d) => Math.abs(d.width - box.width) <= 1 && Math.abs(d.height - box.height) <= 1))
    .map((box) => ({
      level: "error",
      file,
      path: box.page,
      message:
        `図の枠が ${box.width}×${box.height} で描画されました。宣言した大きさ（` +
        `${declared.map((d) => `${d.width}×${d.height}`).join("、")}）と合うように style.css か width / height を直してください。`,
    }));
}

function* visualDefs(defs: Record<string, SlotDef>): Generator<{ width: number; height: number }> {
  for (const def of Object.values(defs)) {
    if (def.type === "visual") yield def;
    if ("fields" in def) yield* visualDefs(def.fields);
  }
}
