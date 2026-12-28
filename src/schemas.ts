import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ErrorObject, ValidateFunction } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import { ROOT } from "./paths.ts";
import type { Draft, Outline, Template, TemplateExamples, TemplateSet, Visuals } from "./types.ts";

const ajv = new Ajv2020({ allErrors: true, verbose: true, discriminator: true, allowUnionTypes: true });

function read(name: string): object {
  return JSON.parse(readFileSync(join(ROOT, "schemas", name), "utf8")) as object;
}

ajv.addSchema(read("common.schema.json"), "common.schema.json");

export const outlineSchema = ajv.compile<Outline>(read("outline.schema.json"));
export const visualsSchema = ajv.compile<Visuals>(read("visuals.schema.json"));
export const draftSchema = ajv.compile<Draft>(read("draft.schema.json"));
export const templateSchema = ajv.compile<Template>(read("template.schema.json"));
export const setSchema = ajv.compile<TemplateSet>(read("set.schema.json"));
export const examplesSchema = ajv.compile<TemplateExamples>(read("examples.schema.json"));

export interface SchemaProblem {
  path: (string | number)[];
  message: string;
}

/** 検証し、問題を項目の場所と直し方の一覧にする。 */
export function schemaProblems(validate: ValidateFunction, data: unknown): SchemaProblem[] {
  if (validate(data)) return [];
  return collapseAnyOf(validate.errors ?? [])
    // どちらも、同じ誤りを required、enum、pattern のエラーがより詳しく伝える
    .filter((e) => e.keyword !== "propertyNames" && e.keyword !== "discriminator")
    .map((e) => describe(e, data));
}

/**
 * anyOf は枝ごとにエラーが出るので、値の型に合う枝（その場所で type と const が失敗していない枝）のエラーだけを残す。
 * 合う枝がなければ、anyOf の description を使った 1 件にまとめる。
 */
function collapseAnyOf(errors: ErrorObject[]): ErrorObject[] {
  let result = errors;
  for (const anyOf of errors.filter((e) => e.keyword === "anyOf")) {
    const prefix = `${anyOf.schemaPath}/`;
    const branches = new Map<string, ErrorObject[]>();
    for (const e of result) {
      if (!e.schemaPath.startsWith(prefix)) continue;
      const branch = e.schemaPath.slice(prefix.length).split("/")[0]!;
      branches.set(branch, [...(branches.get(branch) ?? []), e]);
    }
    // $ref の先で出たエラーは枝の schemaPath を持たないので、エラーの記録がない枝はそれで失敗した（型は合う）とみなす
    const count = Array.isArray(anyOf.schema) ? anyOf.schema.length : 0;
    const fits =
      branches.size < count
        ? []
        : [...branches.values()].find(
            (list) => !list.some((e) => e.instancePath === anyOf.instancePath && (e.keyword === "type" || e.keyword === "const")),
          );
    const merged: ErrorObject = { ...anyOf, keyword: "pattern", params: {} };
    result = result.flatMap((e) => {
      if (e === anyOf) return fits ? [] : [merged];
      return e.schemaPath.startsWith(prefix) && !fits?.includes(e) ? [] : [e];
    });
  }
  return result;
}

const TYPES: Record<string, string> = {
  string: "文字列（数値や日付は引用符で囲む）",
  number: "数値",
  integer: "整数",
  boolean: "true か false",
  array: "配列（- で始まる行の並び）",
  object: "キーと値の組",
  null: "null",
};

function describe(e: ErrorObject, data: unknown): SchemaProblem {
  const path = toPath(e.instancePath, data);
  const params = e.params as Record<string, unknown>;
  const description = (e.parentSchema as { description?: string } | undefined)?.description;
  const at = (message: string, key?: unknown): SchemaProblem => ({
    path: key === undefined ? path : [...path, String(key)],
    message,
  });
  switch (e.keyword) {
    case "required":
      return at("必須の項目がありません。追加してください。", params["missingProperty"]);
    case "additionalProperties":
      return at("定義にない項目です。書き間違いなら直し、不要なら削除してください。", params["additionalProperty"]);
    case "type": {
      const types = [params["type"]].flat().map((t) => TYPES[String(t)] ?? String(t));
      return at(`${types.join("、または ")}で書いてください。`);
    }
    case "enum":
      return at(`${(params["allowedValues"] as unknown[]).join(" / ")} のどれかにしてください。`);
    case "const":
      return at(`${String(params["allowedValue"])} にしてください。`);
    case "pattern":
      return at(`次の形で書いてください: ${description ?? String(params["pattern"])}`, e.propertyName);
    case "minItems":
      return at(`${String(params["limit"])} 個以上にしてください。`);
    case "minimum":
      return at(`${String(params["limit"])} 以上にしてください。`);
    case "exclusiveMinimum":
      return at(`${String(params["limit"])} より大きくしてください。`);
    default:
      return at(e.message ?? e.keyword);
  }
}

/** JSON Pointer をキーの配列にする。配列の添字は数値にする。 */
function toPath(pointer: string, data: unknown): (string | number)[] {
  let value = data;
  return pointer.split("/").slice(1).map((part) => {
    const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
    const step = Array.isArray(value) ? Number(key) : key;
    value = (value as Record<string | number, unknown> | undefined)?.[step];
    return step;
  });
}
