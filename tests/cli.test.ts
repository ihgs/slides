import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";

const icons = (...args: string[]) =>
  execFileSync(process.execPath, ["src/cli.ts", "icons", ...args], { encoding: "utf8" });

test("icons: カンマ区切りは検索語ごとに結果を分けて出す", () => {
  const out = icons("warehouse,zzzz");
  expect(out).toMatch(/== warehouse\nwarehouse /);
  expect(out).toMatch(/== zzzz\n見つかりません/);
});

test("icons: 空白区切りはすべての語を含むものに絞る", () => {
  const out = icons("file", "check");
  expect(out).toMatch(/^file-check /m);
  expect(out).not.toContain("==");
});

test("gallery: --theme の値がないときは使い方を出す", () => {
  expect(() =>
    execFileSync(process.execPath, ["src/cli.ts", "gallery", "--theme"], { encoding: "utf8", stdio: "pipe" }),
  ).toThrow(/gallery \[--theme <theme>/);
});

test("gallery: --set と --theme は同時に指定できない", () => {
  expect(() =>
    execFileSync(process.execPath, ["src/cli.ts", "gallery", "--set", "knowledge", "--theme", "red"], { encoding: "utf8", stdio: "pipe" }),
  ).toThrow(/gallery \[--theme <theme> \| --set <set>\]/);
});

test("templates: デッキのテーマと、使えるテンプレートの定義の場所を出す", () => {
  const out = execFileSync(process.execPath, ["src/cli.ts", "templates", "examples/decks/inventory-renewal"], { encoding: "utf8" });
  expect(out).toMatch(/^テーマ: default$/m);
  expect(out).toMatch(/^テンプレートセット: なし（ベースのテンプレートだけを使う）$/m);
  expect(out).toMatch(/^cover\s+templates\/base\/cover\/template\.yaml$/m);
  expect(out).not.toMatch(/templates\/custom/);
});
