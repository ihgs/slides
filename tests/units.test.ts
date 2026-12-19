import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { searchIcons } from "../src/icons.ts";
import { loadLibrary } from "../src/library.ts";
import { ROOT } from "../src/paths.ts";
import { countChars } from "../src/text.ts";

test.each([
  ["あいう", 3],
  ["abc 1", 2.5],
  ["ｱｲ", 1],
  ["**強調**と`code`", 5],
  ["一行目\n二行目", 6],
])("countChars(%j) = %d", (text, expected) => {
  expect(countChars(text)).toBe(expected);
});

test("アイコンを名前とタグから探せる", () => {
  expect(searchIcons(["warehouse"])[0]?.name).toBe("warehouse");
  expect(searchIcons(["truck"])[0]?.name).toBe("truck");
  expect(searchIcons(["storage"]).map((i) => i.name)).toContain("server");
  expect(searchIcons(["no-such-word"])).toEqual([]);
});

test("custom のテンプレートを読み込み、base との重複はエラーにする", () => {
  const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(ROOT, "templates/base/cover"), join(root, "templates/base/cover"), { recursive: true });
  cpSync(join(ROOT, "templates/base/bullets"), join(root, "templates/custom/bullets"), { recursive: true });
  const library = loadLibrary(root);
  expect([...library.templates.keys()]).toEqual(["cover", "bullets"]);
  expect(library.issues).toEqual([]);

  cpSync(join(ROOT, "templates/base/cover"), join(root, "templates/custom/cover"), { recursive: true });
  expect(loadLibrary(root).issues).toMatchObject([{ level: "error", message: expect.stringMatching(/重複/) }]);
});

test("テンプレートの上限や既定値の矛盾はエラーにする", () => {
  const root = mkdtempSync(join(tmpdir(), "slide-lib-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "templates/custom/broken");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "template.yaml"),
    `version: 1
id: broken
name: あ
use_when: あ
roles: [content]
options: { side: { values: [left, right], default: top } }
slots:
  points: { type: items, required: true, min_items: 5, max_items: 2, fields: { text: { type: text, required: true, max_chars: 9 } } }
`,
  );
  writeFileSync(join(dir, "template.html"), "");
  writeFileSync(join(dir, "style.css"), "");
  expect(loadLibrary(root).issues.map((i) => i.path)).toEqual(["options.side.default", "slots.points.min_items"]);
});
