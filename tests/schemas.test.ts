import { parse } from "yaml";
import { describe, expect, test } from "vitest";
import { examplesSchema, outlineSchema, schemaProblems, setSchema, templateSchema, visualsSchema } from "../src/schemas.ts";

const problems = (schema: Parameters<typeof schemaProblems>[0], yaml: string) =>
  schemaProblems(schema, parse(yaml)).map((p) => `${p.path.join(".")}: ${p.message}`);

const OUTLINE = `
version: 1
id: a
title: あ
summary: あ
audience: あ
goal: あ
theme: default
status: draft
pages: [{ id: p, role: content, title: あ, message: あ, summary: あ, selected_draft: null }]
`;

describe("outline", () => {
  test("正しい例", () => expect(problems(outlineSchema, OUTLINE)).toEqual([]));
  test("©表記を書いた例", () => expect(problems(outlineSchema, OUTLINE + "copyright: © 2026 Example Inc.\n")).toEqual([]));

  test.each([
    ["version: 1", "version: 2", /^version: 1 にして/],
    ["title: あ", "title: 2026", /^title: 文字列/],
    ["title: あ", "title: ''", /^title: .*空白以外/],
    ["id: a", "id: My_Deck", /^id: .*kebab-case/],
    ["status: draft", "status: done", /^status: draft \/ approved/],
    ["selected_draft: null", "selected_draft: abc", /^pages\.0\.selected_draft: .*英小文字 1 文字/],
    ["goal: あ", "duration_min: 0\ngoal: あ", /^duration_min: 0 より大きく/],
    ["goal: あ", "copyright: ''\ngoal: あ", /^copyright: .*空白以外/],
  ])("%s → %s", (from, to, expected) => {
    expect(problems(outlineSchema, OUTLINE.replace(from, to))).toEqual([expect.stringMatching(expected)]);
  });

  test("テーマの代わりにテンプレートセットを書いた例（両方の有無は validate で検査する）", () => {
    expect(problems(outlineSchema, OUTLINE.replace("theme: default", "template_set: knowledge"))).toEqual([]);
    expect(problems(outlineSchema, OUTLINE.replace("theme: default", "template_set: Knowledge"))).toEqual([
      expect.stringMatching(/^template_set: .*kebab-case/),
    ]);
  });

  test("ページが空", () => {
    expect(problems(outlineSchema, OUTLINE.replace(/pages:.*/, "pages: []"))).toEqual(["pages: 1 個以上にしてください。"]);
  });
});

describe("visuals", () => {
  const visuals = (item: string) =>
    problems(visualsSchema, `{ version: 1, page: p, status: draft, decision: あ, visuals: [${item}] }`);
  const common = "id: v, purpose: あ, aspect: square, alt: あ";

  test("kind ごとに必要な項目が変わる", () => {
    expect(visuals(`{ ${common}, kind: diagram, description: あ }`)).toEqual([]);
    expect(visuals(`{ ${common}, kind: image, src: photos/a.png }`)).toEqual([]);
    expect(visuals(`{ ${common}, kind: diagram }`)).toEqual([expect.stringMatching(/^visuals\.0\.description: 必須/)]);
    expect(visuals(`{ ${common}, kind: image }`)).toEqual([expect.stringMatching(/^visuals\.0\.src: 必須/)]);
  });
  test("kind の誤りでは、使える値だけを示す", () => {
    expect(visuals(`{ ${common}, kind: chart }`)).toEqual([
      "visuals.0.kind: diagram / illustration / image のどれかにしてください。",
    ]);
    expect(visuals(`{ ${common} }`)).toEqual([expect.stringMatching(/^visuals\.0\.kind: 必須/)]);
  });
  test.each(["https://e.com/a.png", "/a.png", "../a.png", "x/../a.png"])("src: %s は使えない", (src) => {
    expect(visuals(`{ ${common}, kind: image, src: "${src}" }`)).toEqual([expect.stringMatching(/^visuals\.0\.src: .*assets/)]);
  });
});

describe("template", () => {
  const template = (slots: string, extra = "") =>
    problems(templateSchema, `{ version: 1, id: t, name: あ, use_when: あ, roles: [content], slots: ${slots}${extra} }`);

  test("フッターの位置", () => {
    const slots = "{ a: { type: icon, required: true } }";
    expect(template(slots, ", footer: { page_number: none, copyright: center }")).toEqual([]);
    expect(template(slots, ", footer: {}")).toEqual([]);
    expect(template(slots, ", footer: { page_number: top }")).toEqual([
      "footer.page_number: left / center / right / none のどれかにしてください。",
    ]);
    expect(template(slots, ", footer: { logo: left }")).toEqual([expect.stringMatching(/^footer\.logo: 定義にない/)]);
  });

  test("入れ子のスロット", () => {
    const slots = (max: string) =>
      `{ left: { type: group, required: true, fields: { heading: { type: text, required: true, max_chars: ${max} } } } }`;
    expect(template(slots("10"))).toEqual([]);
    expect(template(slots("0"))).toEqual(["slots.left.fields.heading.max_chars: 1 以上にしてください。"]);
  });
  test("スロットの型と名前の誤り", () => {
    expect(template("{ a: { type: movie, required: true } }")).toEqual([expect.stringMatching(/^slots\.a\.type: text \/ items/)]);
    expect(template("{ BadName: { type: icon, required: true } }")).toEqual([expect.stringMatching(/^slots\.BadName: .*snake_case/)]);
  });
});

describe("set", () => {
  const SET = "{ version: 1, id: knowledge, name: あ, use_when: あ, theme: default, base: [cover, section] }";
  test("正しい例", () => {
    expect(problems(setSchema, SET)).toEqual([]);
    expect(problems(setSchema, SET.replace("[cover, section]", "all"))).toEqual([]);
  });
  test.each([
    ["theme: default, ", "", /^theme: 必須/],
    ["[cover, section]", "every", /^base: /],
    ["[cover, section]", "[]", /^base: 1 個以上/],
    ["[cover, section]", "[Cover]", /^base\.0: .*kebab-case/],
    ["name: あ", "name: あ, extra: 1", /^extra: 定義にない/],
  ])("%s → %s", (from, to, expected) => {
    expect(problems(setSchema, SET.replace(from, to))).toEqual([expect.stringMatching(expected)]);
  });
});

describe("examples", () => {
  const EXAMPLES = "{ version: 1, template: agenda, examples: [{ id: max, name: 最大, options: { side: left }, slots: { title: あ } }] }";
  test("正しい例", () => expect(problems(examplesSchema, EXAMPLES)).toEqual([]));
  test.each([
    ["examples: [{ id: max, name: 最大, options: { side: left }, slots: { title: あ } }]", "examples: []", /^examples: 1 個以上/],
    ["id: max", "id: Max", /^examples\.0\.id: .*kebab-case/],
    ["name: 最大, ", "", /^examples\.0\.name: 必須/],
    ["slots: { title: あ }", "slot: { title: あ }", /^examples\.0\.(slots: 必須|slot: 定義にない)/],
    ["{ side: left }", "{ side: 1 }", /^examples\.0\.options\.side: 文字列/],
  ])("%s → %s", (from, to, expected) => {
    expect(problems(examplesSchema, EXAMPLES.replace(from, to))).toContainEqual(expect.stringMatching(expected));
  });
});
