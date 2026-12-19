import { iconExists } from "./icons.ts";
import { unknownIcon } from "./svg.ts";
import { countChars } from "./text.ts";
import type { Draft, OutlinePage, SlotDef, Template } from "./types.ts";

type Path = readonly (string | number)[];

export interface VisualUse {
  ref: string;
  path: Path;
  width: number;
  height: number;
}

export interface SlotProblem {
  path: Path;
  message: string;
}

/** ドラフトの options と slots をテンプレートの定義と照らし合わせる。 */
export function checkSlots(template: Template, draft: Draft, page: OutlinePage) {
  const problems: SlotProblem[] = [];
  const visuals: VisualUse[] = [];
  const add = (path: Path, message: string) => void problems.push({ path, message });

  for (const [name, value] of Object.entries(draft.options ?? {})) {
    const option = template.options?.[name];
    if (!option) add(["options", name], unknownKey("options", template.options));
    else if (!option.values.includes(value)) add(["options", name], `${option.values.join(" / ")} のどれかにしてください。`);
  }

  const slots = { ...draft.slots };
  for (const [name, def] of Object.entries(template.slots)) {
    if (def.type !== "text" || !def.default_from || slots[name] !== undefined) continue;
    const inherited = page[def.default_from];
    slots[name] = inherited;
    const count = countChars(inherited);
    if (count > def.max_chars) {
      add(
        ["slots", name],
        `outline.yaml の ${def.default_from} が ${count} 文字で、上限の ${def.max_chars} 文字を超えています。` +
          `ドラフトの slots.${name} に短い文を書くか、outline.yaml を短くしてください。`,
      );
      delete slots[name];
      continue;
    }
  }
  const reported = new Set(problems.map((p) => p.path.join(".")));
  checkFields(template.slots, slots, ["slots"], reported);
  return { problems, visuals };

  function checkFields(
    defs: Record<string, SlotDef>,
    values: Record<string, unknown>,
    path: Path,
    skip: ReadonlySet<string> = new Set(),
  ): void {
    for (const name of Object.keys(values)) {
      if (!Object.hasOwn(defs, name)) add([...path, name], unknownKey(path.join("."), defs));
    }
    for (const [name, def] of Object.entries(defs)) {
      const at = [...path, name];
      if (!skip.has(at.join("."))) checkValue(def, values[name], at);
    }
  }

  function checkValue(def: SlotDef, value: unknown, path: Path): void {
    if (value === undefined || value === null) {
      if (def.required) add(path, `テンプレート "${template.id}" では必須です。内容を書いてください。`);
      return;
    }
    switch (def.type) {
      case "text":
        return checkText(value, def.max_chars, path);
      case "items": {
        if (!Array.isArray(value)) return add(path, "配列（- で始まる行の並び）で書いてください。");
        if (value.length < def.min_items || value.length > def.max_items) {
          add(path, `項目は ${def.min_items}〜${def.max_items} 個にしてください（今は ${value.length} 個）。合わなければ別のテンプレートを検討してください。`);
        }
        value.forEach((item: unknown, i) => checkGroup(def.fields, item, [...path, i]));
        return;
      }
      case "group":
        return checkGroup(def.fields, value, path);
      case "visual": {
        if (!isRecord(value) || typeof value["ref"] !== "string" || Object.keys(value).length !== 1) {
          return add(path, "ref: <visuals.yaml の図の id> の形で書いてください。");
        }
        visuals.push({ ref: value["ref"], path: [...path, "ref"], width: def.width, height: def.height });
        return;
      }
      case "icon":
        if (typeof value !== "string") return add(path, "アイコン名を文字列で書いてください。");
        if (!iconExists(value)) add(path, unknownIcon(value));
        return;
      case "table":
        return checkTable(def, value, path);
    }
  }

  function checkGroup(defs: Record<string, SlotDef>, value: unknown, path: Path): void {
    if (isRecord(value)) checkFields(defs, value, path);
    else add(path, `${Object.keys(defs).join(", ")} を持つ項目として書いてください（例: text: ...）。`);
  }

  function checkText(value: unknown, max: number, path: Path): void {
    if (typeof value !== "string") {
      return add(path, `文字列で書いてください。数値や日付は "${String(value)}" のように引用符で囲みます。`);
    }
    if (!value.trim()) return add(path, "空にはできません。表示しないなら null にするか、項目を消してください。");
    const count = countChars(value);
    if (count > max) add(path, `${count} 文字あり、上限の ${max} 文字を超えています（半角は 0.5 文字）。短くするか、内容を分けてください。`);
  }

  function checkTable(def: Extract<SlotDef, { type: "table" }>, value: unknown, path: Path): void {
    const keys = isRecord(value) ? Object.keys(value) : [];
    if (!isRecord(value) || !Array.isArray(value["columns"]) || !Array.isArray(value["rows"]) || keys.length !== 2) {
      return add(path, "columns（見出しの配列）と rows（行の配列）だけを書いてください。");
    }
    const columns: unknown[] = value["columns"];
    const rows: unknown[] = value["rows"];
    if (columns.length < 1 || columns.length > def.max_columns) add([...path, "columns"], `列は 1〜${def.max_columns} 列にしてください。`);
    if (rows.length < 1 || rows.length > def.max_rows) add([...path, "rows"], `行は 1〜${def.max_rows} 行にしてください。`);
    // 左上の見出しなど、空のセルは認める
    const checkCell = (cell: unknown, at: Path) => {
      if (cell !== "") checkText(cell, def.max_cell_chars, at);
    };
    columns.forEach((cell, i) => checkCell(cell, [...path, "columns", i]));
    rows.forEach((row, r) => {
      const at = [...path, "rows", r];
      if (!Array.isArray(row) || row.length !== columns.length) {
        return add(at, `列の数を columns と同じ ${columns.length} にしてください。`);
      }
      row.forEach((cell: unknown, c) => checkCell(cell, [...at, c]));
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unknownKey(place: string, defs: object | undefined): string {
  const names = Object.keys(defs ?? {});
  return `このテンプレートの ${place} にない項目です。使えるもの: ${names.join(", ") || "なし"}`;
}
