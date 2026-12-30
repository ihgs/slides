import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { withPage } from "./browser.ts";
import { emptyDir, writeHtml } from "./build.ts";
import { loadExamples } from "./examples.ts";
import { checkLayout } from "./check.ts";
import type { Deck, DeckPage } from "./deck.ts";
import type { Issue } from "./issues.ts";
import { COPYRIGHT_MAX_CHARS, loadLibrary, type Library } from "./library.ts";
import { ROOT } from "./paths.ts";
import { renderDeck } from "./render.ts";
import type { SlotDef, Template, Visual } from "./types.ts";
import { countChars } from "./text.ts";
import type { YamlFile } from "./yaml-file.ts";

type Size = "min" | "max";

const FILLER =
  "在庫の照合を手作業で行うと確認に時間がかかり、差異に気づくのが遅れてしまうため、" +
  "全拠点が同じデータを使い、入出庫のたびに自動で照合する仕組みへ段階的に切り替えることを提案する。";

/**
 * テンプレートの定義から最少と上限の例を作り、options の全組み合わせで描画して検査する。
 * theme を省略すると、セットのテンプレートはセットのテーマ、ベーステンプレートは default で描画する。
 */
export async function checkTemplate(
  id: string,
  library: Library = loadLibrary(),
  { theme: themeOption, outDir = join(ROOT, "build/templates", id) }: { theme?: string; outDir?: string } = {},
): Promise<{ issues: Issue[]; output?: { html: string; screenshots: string } }> {
  const entry = library.templates.get(id);
  if (!entry) {
    const known = [...library.templates.keys()].join(", ");
    const issues = library.issues.length > 0 ? [...library.issues] : [];
    issues.push({ level: "error", file: join(ROOT, "templates"), message: `テンプレート "${id}" を読み込めません。使えるもの: ${known}` });
    return { issues };
  }
  const theme = themeOption ?? (entry.set !== undefined ? library.sets.get(entry.set)?.data.theme : undefined) ?? "default";
  const file = join(entry.dir, "template.yaml");
  const dir = outDir;
  const pages = samplePages(entry.data, file, dir).map((s) => s.page);
  // 書いた例があっても、上限まで埋まっているとは限らないので、自動生成の例は必ず検査する
  const examples = loadExamples(entry.dir, entry.data, dir);
  pages.push(...(examples.samples ?? []).map((s) => s.page));
  const deck = sampleDeck({ id: entry.data.id, title: entry.data.name, theme, file, root: dir }, pages);
  const html = join(dir, "index.html");
  const screenshots = join(dir, "screenshots");
  mkdirSync(dir, { recursive: true });
  emptyDir(screenshots);
  writeHtml(html, renderDeck(deck, library));

  const findings = await checkLayout(html, screenshots, ({ page }) => page);
  const issues = [...examples.issues, ...findings.map((f): Issue => ({ level: f.level, file, path: f.page, message: f.problem }))];
  issues.push(...(await checkVisualSizes(html, entry.data, file)));
  return { issues, output: { html, screenshots } };
}

/** 自動生成した例の 1 ページ分。gallery でも使う。 */
export interface Sample {
  page: DeckPage;
  /** example は examples.yaml に書いた例 */
  size: Size | "example";
  /** examples.yaml の例の見出し */
  name?: string;
  options: Record<string, string>;
}

/**
 * テンプレートの定義から、上限と最少の例を options の全組み合わせで作る。ページ ID には prefix を付ける。
 * labels を指定すると、文の先頭に枠の名前（【points[2].text】など）を入れる。文字数は変わらない。
 */
export function samplePages(template: Template, file: string, root: string, prefix = "", { labels = false } = {}): Sample[] {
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
        slots: sampleFields(template.slots, size, visuals, labels ? "" : undefined),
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
  {
    id,
    title,
    theme,
    file,
    root,
    copyright = `© ${filler(COPYRIGHT_MAX_CHARS - 1)}`,
  }: { id: string; title: string; theme: string; file: string; root: string; copyright?: string },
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
      copyright,
      status: "approved" as const,
      pages: pages.map((p) => p.outline),
    }),
    pages,
  };
}

/** label は枠の名前の接頭辞（例の文に名前を入れないときは undefined） */
function sampleFields(defs: Record<string, SlotDef>, size: Size, visuals: Visual[], label?: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(defs).map(([name, def]) => [name, sample(def, size, visuals, label === undefined ? undefined : label + name)]),
  );
}

function sample(def: SlotDef, size: Size, visuals: Visual[], label?: string): unknown {
  if (size === "min" && !def.required) return null;
  switch (def.type) {
    case "text":
      return labeled(label, size === "min" ? Math.min(2, def.max_chars) : def.max_chars, size);
    case "items":
      return Array.from({ length: size === "min" ? def.min_items : def.max_items }, (_, i) =>
        sampleFields(def.fields, size, visuals, label === undefined ? undefined : `${label}[${i + 1}].`),
      );
    case "group":
      return sampleFields(def.fields, size, visuals, label === undefined ? undefined : `${label}.`);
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
        alt: label === undefined ? "図の枠" : `図の枠（${label}）`,
      });
      return { ref: id };
    }
    case "table": {
      const max = size === "min" ? 2 : def.max_cell_chars;
      const columns = size === "min" ? 1 : def.max_columns;
      const rows = size === "min" ? 1 : def.max_rows;
      const cell = (name: string) => labeled(label === undefined ? undefined : name, max, size);
      return {
        columns: Array.from({ length: columns }, (_, c) => cell(`列${c + 1}`)),
        rows: Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => cell(`${r + 1}-${c + 1}`))),
      };
    }
  }
}

/**
 * 文字数 length の例の文。label があれば先頭に【label】を入れ、残りを埋め草で埋める。最少の例は枠の名前だけにする。
 * 名前は全角にする（半角の英字の並びは途中で改行されず、狭い枠で行が増えるため）。入らなければ最後の名前だけにし、それも入らなければ付けない。
 */
function labeled(label: string | undefined, length: number, size: Size): string {
  if (label === undefined) return filler(length);
  const last = label.split(/[.[\]]+/).filter(Boolean).at(-1) ?? label;
  const head = [label, last].map((l) => `【${toFullWidth(l)}】`).find((h) => countChars(h) <= length);
  if (head === undefined) return filler(length);
  // 名前で句読点の位置がずれると、行頭の禁則で上限ちょうどの文が 1 行増えることがあるので、1 字の余裕を残す
  return size === "min" ? head : head + filler(Math.max(0, length - countChars(head) - 1));
}

function toFullWidth(text: string): string {
  return text.replace(/[\u0021-\u007e]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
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
