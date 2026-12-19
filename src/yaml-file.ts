import type { ValidateFunction } from "ajv";
import { existsSync, readFileSync } from "node:fs";
import { isNode, LineCounter, parseDocument } from "yaml";
import { formatPath, type Issue } from "./issues.ts";
import { schemaProblems } from "./schemas.ts";

export interface YamlFile<T> {
  file: string;
  data: T;
  /** 項目を指定して問題を作る。行番号は自動で付く */
  issue(level: Issue["level"], path: readonly PropertyKey[], message: string): Issue;
}

export interface YamlResult<T> {
  value?: YamlFile<T>;
  issues: Issue[];
}

/** YAML を読み、JSON Schemaで検証する。問題があれば value を返さず issues に入れる。 */
export function readYaml<T>(file: string, schema: ValidateFunction<T>): YamlResult<T> {
  if (!existsSync(file)) {
    return { issues: [{ level: "error", file, message: "ファイルがありません。作成してください。" }] };
  }
  const lineCounter = new LineCounter();
  const doc = parseDocument(readFileSync(file, "utf8"), { lineCounter });
  if (doc.errors.length > 0) {
    return {
      issues: doc.errors.map((e) => ({
        level: "error",
        file,
        line: lineCounter.linePos(e.pos[0]).line,
        message: `YAML の書式が正しくありません: ${e.message.split("\n")[0]}`,
      })),
    };
  }

  const lineOf = (path: readonly PropertyKey[]): number | undefined => {
    // 項目がないときは、それを含む親の行を返す
    for (let n = path.length; n > 0; n--) {
      const node = doc.getIn(path.slice(0, n), true);
      if (isNode(node) && node.range) return lineCounter.linePos(node.range[0]).line;
    }
    return undefined;
  };
  const issue: YamlFile<T>["issue"] = (level, path, message) => ({
    level,
    file,
    path: formatPath(path),
    line: lineOf(path),
    message,
  });

  const data: unknown = doc.toJS();
  const problems = schemaProblems(schema, data);
  if (problems.length > 0) return { issues: problems.map((p) => issue("error", p.path, p.message)) };
  return { value: { file, data: data as T, issue }, issues: [] };
}
