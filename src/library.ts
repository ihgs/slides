import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Issue } from "./issues.ts";
import { ROOT } from "./paths.ts";
import { templateSchema } from "./schemas.ts";
import type { Footer, SlotDef, Template } from "./types.ts";
import { readYaml, type YamlFile } from "./yaml-file.ts";

/** outline.yaml の copyright の文字数の上限。template-check の例もこの長さで埋める */
export const COPYRIGHT_MAX_CHARS = 40;

/** template.yaml の footer に既定値を補う。 */
export function resolveFooter(template: Template): Footer {
  return { page_number: "right", copyright: "left", ...template.footer };
}

export interface Library {
  templates: Map<string, { dir: string; data: Template }>;
  themes: Map<string, { file: string; colors: ReadonlySet<string> }>;
  issues: Issue[];
}

/** base と custom のテンプレートとテーマを読み込む。 */
export function loadLibrary(root: string = ROOT): Library {
  const library: Library = { templates: new Map(), themes: new Map(), issues: [] };
  const duplicate = (file: string, id: string) =>
    library.issues.push({
      level: "error",
      file,
      message: `ID "${id}" が base と custom で重複しています。custom 側の名前を変えてください。`,
    });

  for (const dir of entries(root, "templates")) {
    const file = join(dir, "template.yaml");
    const { value, issues } = readYaml(file, templateSchema);
    library.issues.push(...issues);
    if (!value) continue;
    library.issues.push(...checkLimits(value));
    for (const name of ["template.html", "style.css"]) {
      if (!existsSync(join(dir, name))) {
        library.issues.push({ level: "error", file: join(dir, name), message: "ファイルがありません。作成してください。" });
      }
    }
    const id = basename(dir);
    if (value.data.id !== id) {
      library.issues.push(value.issue("error", ["id"], `ディレクトリ名と同じ "${id}" にしてください。`));
    } else if (library.templates.has(id)) duplicate(file, id);
    else library.templates.set(id, { dir, data: value.data });
  }

  for (const dir of entries(root, "themes")) {
    const file = join(dir, "theme.css");
    const id = basename(dir);
    if (!existsSync(file)) {
      library.issues.push({ level: "error", file, message: "ファイルがありません。作成してください。" });
    } else if (library.themes.has(id)) duplicate(file, id);
    else {
      const names = readFileSync(file, "utf8").matchAll(/(--c-[\w-]+)\s*:/g);
      library.themes.set(id, { file, colors: new Set([...names].map((m) => m[1]!)) });
    }
  }
  return library;
}

/** JSON Schema では表せない、項目どうしの関係を検査する。 */
function checkLimits(template: YamlFile<Template>): Issue[] {
  const issues: Issue[] = [];
  for (const [name, option] of Object.entries(template.data.options ?? {})) {
    if (!option.values.includes(option.default)) {
      issues.push(template.issue("error", ["options", name, "default"], "values のどれかにしてください。"));
    }
  }
  const visit = (slots: Record<string, SlotDef>, path: string[]): void => {
    for (const [name, slot] of Object.entries(slots)) {
      const at = [...path, name];
      if (slot.type === "items" && slot.min_items > slot.max_items) {
        issues.push(template.issue("error", [...at, "min_items"], "max_items 以下にしてください。"));
      }
      if ("fields" in slot) visit(slot.fields, [...at, "fields"]);
    }
  };
  visit(template.data.slots, ["slots"]);
  const footer = resolveFooter(template.data);
  if (footer.page_number !== "none" && footer.page_number === footer.copyright) {
    issues.push(
      template.issue("error", ["footer", "page_number"], `copyright と同じ位置（${footer.copyright}）です。別の位置か none にしてください。`),
    );
  }
  return issues;
}

function entries(root: string, kind: "templates" | "themes"): string[] {
  return ["base", "custom"].flatMap((group) => listDirs(join(root, kind, group)).map((name) => join(root, kind, group, name)));
}

export function listDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

export function listFiles(dir: string, extension: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(extension))
    .sort();
}
