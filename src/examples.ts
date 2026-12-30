import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DeckPage } from "./deck.ts";
import type { Issue } from "./issues.ts";
import { examplesSchema } from "./schemas.ts";
import { checkSlots } from "./slots.ts";
import type { Sample } from "./template-check.ts";
import type { SlotDef, Template, Visual } from "./types.ts";
import { readYaml, type YamlFile } from "./yaml-file.ts";

/**
 * テンプレートのディレクトリの examples.yaml を読み、例のページにする。
 * ファイルがなければ samples は undefined。誤りがあれば issues に入れ、samples は undefined にする。
 */
export function loadExamples(dir: string, template: Template, root: string, prefix = ""): { samples?: Sample[]; issues: Issue[] } {
  const file = join(dir, "examples.yaml");
  if (!existsSync(file)) return { issues: [] };
  const { value: yaml, issues } = readYaml(file, examplesSchema);
  if (!yaml) return { issues };
  const { data } = yaml;
  if (data.template !== template.id) {
    issues.push(yaml.issue("error", ["template"], `テンプレートの ID と同じ "${template.id}" にしてください。`));
  }
  const ids = new Set<string>();
  data.examples.forEach((example, i) => {
    if (ids.has(example.id)) issues.push(yaml.issue("error", ["examples", i, "id"], `例の ID "${example.id}" が重複しています。別の名前にしてください。`));
    ids.add(example.id);
  });

  const samples = data.examples.map((example, i): Sample => {
    const id = `${prefix}example-${example.id}`;
    const visuals: Visual[] = [];
    const draft = {
      version: 1 as const,
      page: id,
      concept: example.name,
      template: template.id,
      ...(example.options !== undefined && { options: example.options }),
      slots: prepare(template.slots, example.slots, visuals),
    };
    const outline = { id, role: template.roles[0]!, title: example.name, message: example.name, summary: example.name, selected_draft: "a" };
    for (const problem of checkSlots(template, draft, outline).problems) {
      issues.push(yaml.issue("error", ["examples", i, ...problem.path], problem.message));
    }
    const page: DeckPage = {
      dir: join(root, "pages", id),
      outline,
      visualsFile: file,
      visuals: wrap(yaml, { version: 1 as const, page: id, status: "approved" as const, decision: "例", visuals }),
      drafts: new Map([["a", wrap(yaml, draft)]]),
      draftIds: ["a"],
    };
    return { page, size: "example", name: example.name, options: { ...example.options } };
  });
  return issues.some((issue) => issue.level === "error") ? { issues } : { samples, issues };
}

/**
 * 例の slots を、ドラフトとして描画できる形にする。
 * 図のスロットは説明の文から仮枠の図を作り、default_from で引き継ぐスロットは、書かれていなければ表示しない（null）。
 */
function prepare(defs: Record<string, SlotDef>, values: Record<string, unknown>, visuals: Visual[]): Record<string, unknown> {
  const result: Record<string, unknown> = { ...values };
  for (const [name, def] of Object.entries(defs)) {
    const value = values[name];
    if (def.type === "text" && def.default_from && value === undefined) result[name] = null;
    if (def.type === "visual" && (typeof value === "string" || (value === undefined && def.required))) {
      const id = `visual-${visuals.length + 1}`;
      visuals.push({
        id,
        kind: "diagram",
        purpose: "例",
        description: typeof value === "string" ? value : `${def.width}×${def.height}`,
        aspect: "landscape",
        alt: "図の枠",
      });
      result[name] = { ref: id };
    }
    if (def.type === "items" && Array.isArray(value)) {
      result[name] = value.map((item: unknown) => (isRecord(item) ? prepare(def.fields, item, visuals) : item));
    }
    if (def.type === "group" && isRecord(value)) result[name] = prepare(def.fields, value, visuals);
  }
  return result;
}

function wrap<T>(yaml: YamlFile<unknown>, data: T): YamlFile<T> {
  return { file: yaml.file, data, issue: yaml.issue };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
