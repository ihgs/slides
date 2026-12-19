import { relative } from "node:path";

export interface Issue {
  level: "error" | "warning";
  file: string;
  /** YAML の項目（例: pages[1].title）。SVG では要素名 */
  path?: string | undefined;
  line?: number | undefined;
  /** 何が問題で、どう直すか */
  message: string;
}

export function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>(
    (out, key) => (typeof key === "number" ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key)),
    "",
  );
}

/** 作業フォルダの中なら相対パス、外なら絶対パスにする。 */
export function displayPath(file: string): string {
  const local = relative(process.cwd(), file);
  return local.startsWith("..") ? file : local;
}

export function formatIssue(issue: Issue): string {
  const where = displayPath(issue.file) + (issue.line ? `:${issue.line}` : "");
  const label = issue.level === "error" ? "エラー" : "警告";
  return `${label} ${where}${issue.path ? ` [${issue.path}]` : ""}\n  ${issue.message}`;
}
