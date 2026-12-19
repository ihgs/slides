import { readFileSync } from "node:fs";
import { iconExists } from "./icons.ts";
import type { Issue } from "./issues.ts";
import { parseXml, textContent, walk, XmlError, type XmlElement } from "./xml.ts";

export const MIN_FONT_SIZE = 16;

const ELEMENTS = new Set(
  ("svg g defs title desc path rect circle ellipse line polyline polygon text tspan use marker clipPath " +
    "linearGradient radialGradient stop").split(" "),
);
const COLOR_ATTRS = new Set(["fill", "stroke", "color", "stop-color"]);
const NUMBER = /^\d*\.?\d+$/;

export interface SvgInfo {
  width: number;
  height: number;
  /** 図の中でいちばん小さい文字。文字がなければ undefined */
  minFontSize: number | undefined;
  /** <text> ごとの文字 */
  texts: string[];
}

/** SVG を docs/yaml-spec.md の規則で検査する。errors があっても、読めた範囲の info を返す。 */
export function checkSvg(file: string, colors: ReadonlySet<string>): { info?: SvgInfo; issues: Issue[] } {
  let root: XmlElement;
  try {
    root = parseXml(readFileSync(file, "utf8"));
  } catch (e) {
    if (!(e instanceof XmlError)) throw e;
    return { issues: [{ level: "error", file, line: e.line, message: `SVG として読めません: ${e.message}` }] };
  }

  const issues: Issue[] = [];
  const error = (el: XmlElement, message: string) =>
    issues.push({ level: "error", file, path: `<${el.name}>`, line: el.line, message });

  if (root.name !== "svg") {
    error(root, "最上位の要素は <svg> にしてください。");
    return { issues };
  }
  const viewBox = /^0 0 (\d*\.?\d+) (\d*\.?\d+)$/.exec(root.attrs["viewBox"]?.trim().replace(/[\s,]+/g, " ") ?? "");
  const width = Number(viewBox?.[1]);
  const height = Number(viewBox?.[2]);
  if (!(width > 0 && height > 0)) {
    error(root, 'viewBox を "0 0 幅 高さ" の形で指定してください。幅と高さは、使うテンプレートの枠に合わせます。');
  }
  for (const name of ["width", "height"]) {
    if (root.attrs[name] !== undefined) error(root, `${name} 属性を削除してください。大きさは viewBox だけで決めます。`);
  }

  const ids = new Set<string>();
  for (const [el] of walk(root)) {
    const id = el.attrs["id"];
    if (id === undefined) continue;
    if (ids.has(id)) error(el, `id "${id}" が重複しています。別の名前にしてください。`);
    ids.add(id);
  }

  const texts: string[] = [];
  let minFontSize: number | undefined;

  for (const [el, ancestors] of walk(root)) {
    if (!ELEMENTS.has(el.name)) {
      error(el, `<${el.name}> は使えません。使える要素: ${[...ELEMENTS].join(" ")}`);
      continue;
    }
    if (el.name === "svg" && ancestors.length > 0) error(el, "<svg> を入れ子にできません。<g> を使ってください。");

    for (const [name, value] of Object.entries(el.attrs)) {
      if (name === "style") error(el, "style 属性は使えません。fill や stroke などの属性で指定してください。");
      else if (name === "font-family") error(el, "font-family は指定できません。フォントはテーマで決まります。");
      else if (/^on/i.test(name)) error(el, `${name} 属性は使えません。削除してください。`);
      else if (/href$/i.test(name)) checkHref(el, name, value);
      else if (COLOR_ATTRS.has(name)) checkColor(el, name, value);
      else checkUrls(el, name, value);
    }

    if (el.name === "text") texts.push(textContent(el).trim());
    if (el.name === "text" || el.name === "tspan") {
      const hasOwnText = el.children.some((c) => c.type === "text" && c.text.trim());
      const size = [el, ...ancestors.toReversed()].map((e) => e.attrs["font-size"]).find((s) => s !== undefined);
      if (hasOwnText) {
        if (size === undefined) error(el, `font-size を指定してください（${MIN_FONT_SIZE} 以上）。`);
        else if (!NUMBER.test(size)) error(el, `font-size="${size}" は、単位を付けない数値にしてください。`);
        else {
          if (Number(size) < MIN_FONT_SIZE) {
            error(el, `文字が小さすぎます（${size}）。${MIN_FONT_SIZE} 以上にし、入らなければ文字を減らしてください。`);
          }
          minFontSize = Math.min(minFontSize ?? Infinity, Number(size));
        }
      }
    }
  }
  return {
    issues,
    ...(width > 0 && height > 0 ? { info: { width, height, minFontSize, texts } } : {}),
  };

  function checkHref(el: XmlElement, name: string, value: string): void {
    if (name !== "href") return void error(el, `${name} ではなく href を使ってください。`);
    if (value.startsWith("#")) {
      if (!ids.has(value.slice(1))) error(el, `参照先の id "${value.slice(1)}" が、この SVG にありません。`);
      return;
    }
    const icon = /^icon:(.*)$/.exec(value)?.[1];
    if (icon === undefined || el.name !== "use") {
      return void error(el, `href="${value}" は使えません。<use> で "icon:アイコン名" か "#id" を指定してください。`);
    }
    if (!iconExists(icon)) error(el, unknownIcon(icon));
    for (const size of ["width", "height"]) {
      if (!NUMBER.test(el.attrs[size] ?? "")) error(el, `アイコンの ${size} を数値で指定してください。`);
    }
  }

  function checkColor(el: XmlElement, name: string, value: string): void {
    if (value === "none" || value === "currentColor") return;
    const variable = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    if (variable && colors.has(variable)) return;
    if (/^url\(/.test(value)) return checkUrls(el, name, value);
    error(el, `${name}="${value}" は使えません。テーマの色を var(...) で指定してください: ${[...colors].join(" ")}`);
  }

  function checkUrls(el: XmlElement, name: string, value: string): void {
    for (const match of value.matchAll(/url\(\s*([^)]*)\)/gi)) {
      const id = /^#([\w-]+)$/.exec(match[1]!.trim())?.[1];
      if (!id || !ids.has(id)) error(el, `${name}="${value}" の参照先が、この SVG の id にありません。`);
    }
  }
}

export function unknownIcon(name: string): string {
  return `アイコン "${name}" はありません。npm run slide -- icons <英語の検索語> で探してください。`;
}
