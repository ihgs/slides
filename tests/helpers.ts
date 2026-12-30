import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { ROOT } from "../src/paths.ts";

export const SAMPLE = join(ROOT, "examples/decks/inventory-renewal");

/** root/templates/custom/<id>/set.yaml を書く。テンプレートはこのディレクトリの下に置く */
export function writeSet(root: string, id: string, { theme = "default", base = "all" }: { theme?: string; base?: string } = {}): string {
  const dir = join(root, "templates/custom", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "set.yaml"), `version: 1\nid: ${id}\nname: ${id}\nuse_when: 検査用\ntheme: ${theme}\nbase: ${base}\n`);
  return dir;
}

/** サンプルのデッキを一時フォルダに複製する。テストの終わりに消す。 */
export function copyDeck() {
  const root = mkdtempSync(join(tmpdir(), "slide-deck-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "inventory-renewal");
  cpSync(SAMPLE, dir, { recursive: true, filter: (path) => path !== join(SAMPLE, "build") });
  return {
    dir,
    /** ファイル内の文字列を 1 か所置き換える */
    edit(file: string, from: string, to: string) {
      const path = join(dir, file);
      const before = readFileSync(path, "utf8");
      if (!before.includes(from)) throw new Error(`${file} に "${from}" がありません`);
      writeFileSync(path, before.replace(from, () => to));
    },
    write: (file: string, content: string) => writeFileSync(join(dir, file), content),
    remove: (file: string) => rmSync(join(dir, file), { recursive: true }),
  };
}

/** my-visual（text-visual の複製）の examples.yaml */
export const MY_EXAMPLES = `version: 1
template: my-visual
examples:
  - id: typical
    name: よくある使い方
    options: { visual_side: left }
    slots:
      title: 在庫照合の現状
      lead: 3 拠点が別々の表で管理している
      points:
        - text: 照合は週 1 回の手作業
        - text: 差異に気づくのは欠品の後
      visual: 3 拠点が別々の表で在庫を管理している図
  - id: short
    name: 要点 1 つ
    slots:
      title: 一元化の効果
      points:
        - text: 照合の手間がなくなる
`;
