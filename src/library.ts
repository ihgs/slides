import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Issue } from "./issues.ts";
import { ROOT } from "./paths.ts";
import { setSchema, templateSchema } from "./schemas.ts";
import type { Footer, Outline, SlotDef, Template, TemplateSet } from "./types.ts";
import { readYaml, type YamlFile } from "./yaml-file.ts";

/** outline.yaml の copyright の文字数の上限。template-check の例もこの長さで埋める */
export const COPYRIGHT_MAX_CHARS = 40;

/** template.yaml の footer に既定値を補う。 */
export function resolveFooter(template: Template): Footer {
  return { page_number: "right", copyright: "left", ...template.footer };
}

export interface TemplateEntry {
  dir: string;
  data: Template;
  /** カスタムなら属するセットの ID。ベースは undefined */
  set?: string;
}

export interface Library {
  templates: Map<string, TemplateEntry>;
  sets: Map<string, { dir: string; data: TemplateSet }>;
  /** custom は themes/custom/ にあるテーマ */
  themes: Map<string, { file: string; colors: ReadonlySet<string>; custom: boolean }>;
  issues: Issue[];
}

/** base のテンプレートと custom のテンプレートセット、両方のテーマを読み込む。 */
export function loadLibrary(root: string = ROOT): Library {
  const library: Library = { templates: new Map(), sets: new Map(), themes: new Map(), issues: [] };
  const duplicate = (file: string, id: string) =>
    library.issues.push({
      level: "error",
      file,
      message: `ID "${id}" が base と custom で重複しています。custom 側の名前を変えてください。`,
    });

  const loadTemplate = (dir: string, set?: string) => {
    const file = join(dir, "template.yaml");
    const { value, issues } = readYaml(file, templateSchema);
    library.issues.push(...issues);
    if (!value) return;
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
    else library.templates.set(id, { dir, data: value.data, ...(set !== undefined && { set }) });
  };

  for (const name of listDirs(join(root, "templates/base"))) loadTemplate(join(root, "templates/base", name));

  const sets: YamlFile<TemplateSet>[] = [];
  for (const name of listDirs(join(root, "templates/custom"))) {
    const dir = join(root, "templates/custom", name);
    const file = join(dir, "set.yaml");
    if (!existsSync(file)) {
      library.issues.push({
        level: "error",
        file,
        message:
          "テンプレートセットの set.yaml がありません。カスタムのテンプレートは templates/custom/<セット ID>/<テンプレート ID>/ に置き、" +
          "セットのディレクトリに set.yaml を書いてください（docs/templates.md の「テンプレートセット」）。",
      });
      continue;
    }
    const { value, issues } = readYaml(file, setSchema);
    library.issues.push(...issues);
    if (!value) continue;
    if (value.data.id !== name) {
      library.issues.push(value.issue("error", ["id"], `ディレクトリ名と同じ "${name}" にしてください。`));
      continue;
    }
    sets.push(value);
    library.sets.set(name, { dir, data: value.data });
    for (const child of listDirs(dir)) loadTemplate(join(dir, child), name);
  }

  for (const group of ["base", "custom"]) {
    for (const name of listDirs(join(root, "themes", group))) {
      const file = join(root, "themes", group, name, "theme.css");
      if (!existsSync(file)) {
        library.issues.push({ level: "error", file, message: "ファイルがありません。作成してください。" });
      } else if (library.themes.has(name)) duplicate(file, name);
      else {
        const names = readFileSync(file, "utf8").matchAll(/(--c-[\w-]+)\s*:/g);
        library.themes.set(name, { file, colors: new Set([...names].map((m) => m[1]!)), custom: group === "custom" });
      }
    }
  }

  const baseIds = [...library.templates.values()].filter((t) => t.set === undefined).map((t) => t.data.id);
  for (const set of sets) {
    const { theme, base } = set.data;
    if (!library.themes.has(theme)) {
      library.issues.push(set.issue("error", ["theme"], `テーマ "${theme}" がありません。使えるもの: ${[...library.themes.keys()].join(", ")}`));
    }
    if (base === "all") continue;
    base.forEach((id, i) => {
      if (!baseIds.includes(id)) {
        library.issues.push(set.issue("error", ["base", i], `ベーステンプレート "${id}" がありません。使えるもの: ${baseIds.join(", ")}`));
      }
    });
  }
  return library;
}

/** デッキのテーマ。template_set を指定していればセットのテーマ。見つからなければ undefined */
export function deckTheme(outline: Outline, library: Library): string | undefined {
  return outline.template_set !== undefined ? library.sets.get(outline.template_set)?.data.theme : outline.theme;
}

/** デッキで使えるテンプレートの ID。セットがあればセットのテンプレートと base に挙げたもの、なければベースだけ */
export function deckTemplates(outline: Outline, library: Library): string[] {
  return setTemplates(outline.template_set, library);
}

/** セット専用のテーマなら、それを指定したセットの ID。専用でなければ空（docs/templates.md の「セット専用のテーマ」） */
export function dedicatedSets(themeId: string, library: Library): string[] {
  if (!library.themes.get(themeId)?.custom) return [];
  return [...library.sets.values()].filter((s) => s.data.theme === themeId).map((s) => s.data.id);
}

/** セットを使わないデッキの theme に書けるテーマの ID */
export function freeThemes(library: Library): string[] {
  return [...library.themes.keys()].filter((id) => dedicatedSets(id, library).length === 0);
}

/**
 * テーマで使われうるテンプレートの ID。セット専用のテーマなら、そのセットで使えるものだけ。
 * それ以外は、ベーステンプレートすべてと、そのテーマを指定したセットのテンプレート
 */
export function themeTemplates(themeId: string, library: Library): string[] {
  const dedicated = dedicatedSets(themeId, library);
  const used = new Set(
    dedicated.length > 0
      ? dedicated.flatMap((id) => setTemplates(id, library))
      : [...library.templates.values()]
          .filter((t) => t.set === undefined || library.sets.get(t.set)?.data.theme === themeId)
          .map((t) => t.data.id),
  );
  return [...library.templates.keys()].filter((id) => used.has(id));
}

/** セットで使えるテンプレートの ID（set が undefined ならベースだけ）。base に挙げた順、セットのテンプレートの順に並べる */
export function setTemplates(setId: string | undefined, library: Library): string[] {
  const entries = [...library.templates.values()];
  const baseIds = entries.filter((t) => t.set === undefined).map((t) => t.data.id);
  if (setId === undefined) return baseIds;
  const set = library.sets.get(setId);
  if (!set) return [];
  const base = set.data.base === "all" ? baseIds : set.data.base.filter((id) => baseIds.includes(id));
  return [...base, ...entries.filter((t) => t.set === set.data.id).map((t) => t.data.id)];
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
