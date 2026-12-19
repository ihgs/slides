import { serializeXml } from "./html.ts";
import { readIcon } from "./icons.ts";
import { parseXml, type XmlElement, type XmlNode } from "./xml.ts";

/** 検証済みの SVG を HTML に埋め込める形にする。アイコンを展開し、id に接頭辞を付ける。 */
export function embedSvg(source: string, alt: string, idPrefix: string): string {
  const root = convert(parseXml(source), idPrefix);
  root.attrs = { ...root.attrs, role: "img", "aria-label": alt };
  return serializeXml(root);
}

/** 本文用のアイコン。飾りなので読み上げの対象から外す。 */
export function embedIcon(name: string): string {
  return serializeXml(iconElement(name, { class: "icon", "aria-hidden": "true" }));
}

function convert(element: XmlElement, prefix: string): XmlElement {
  const attrs: Record<string, string> = {};
  for (const [name, value] of Object.entries(element.attrs)) {
    if (name === "id") attrs[name] = prefix + value;
    else if (name === "href" && value.startsWith("#")) attrs[name] = `#${prefix}${value.slice(1)}`;
    else attrs[name] = value.replace(/url\(\s*#([\w-]+)\s*\)/g, `url(#${prefix}$1)`);
  }
  const icon = /^icon:(.+)$/.exec(attrs["href"] ?? "")?.[1];
  if (element.name === "use" && icon) {
    const { href: _href, transform, ...rest } = attrs;
    const svg = iconElement(icon, rest);
    // 入れ子の <svg> では transform が効かない環境があるので、外側の <g> に付ける
    return transform ? { type: "element", name: "g", attrs: { transform }, children: [svg], line: element.line } : svg;
  }
  const children = element.children.map((c): XmlNode => (c.type === "element" ? convert(c, prefix) : c));
  return { ...element, attrs, children };
}

function iconElement(name: string, attrs: Record<string, string>): XmlElement {
  const icon = readIcon(name);
  const { class: _class, xmlns: _xmlns, ...own } = icon.attrs;
  return { ...icon, attrs: { ...own, ...attrs } };
}
