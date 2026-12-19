import type { XmlNode } from "./xml.ts";

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 本文の書式（**強調**、`コード`、改行）を HTML にする。 */
export function richText(text: string): string {
  return text
    .trim()
    .split(/(`[^`]+`)/)
    .map((part) =>
      /^`[^`]+`$/.test(part)
        ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
        : escapeHtml(part).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"),
    )
    .join("")
    .replace(/\r?\n/g, "<br>");
}

export function serializeXml(node: XmlNode): string {
  if (node.type === "text") return escapeHtml(node.text);
  const attrs = Object.entries(node.attrs).map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join("");
  return `<${node.name}${attrs}>${node.children.map(serializeXml).join("")}</${node.name}>`;
}
