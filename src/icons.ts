import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./paths.ts";
import { parseXml, type XmlElement } from "./xml.ts";

const LUCIDE = join(ROOT, "node_modules/lucide-static");

export function iconExists(name: string): boolean {
  return /^[a-z0-9-]+$/.test(name) && existsSync(join(LUCIDE, "icons", `${name}.svg`));
}

/** 名前とタグから探す。すべての語に当てはまるものを、名前が一致する順に返す。 */
export function searchIcons(words: string[]): { name: string; tags: string[] }[] {
  const all = JSON.parse(readFileSync(join(LUCIDE, "tags.json"), "utf8")) as Record<string, string[]>;
  const query = words.map((w) => w.toLowerCase());
  const score = (name: string) =>
    (name === query.join("-") ? 10 : 0) +
    query.filter((w) => name.split("-").includes(w)).length * 2 + query.filter((w) => name.includes(w)).length;
  return Object.entries(all)
    .filter(([name, tags]) => iconExists(name) && query.every((w) => name.includes(w) || tags.some((t) => t.includes(w))))
    .map(([name, tags]) => ({ name, tags }))
    .sort((a, b) => score(b.name) - score(a.name) || a.name.localeCompare(b.name));
}

/** アイコンを <svg> 要素として読む。 */
export function readIcon(name: string): XmlElement {
  return parseXml(readFileSync(join(LUCIDE, "icons", `${name}.svg`), "utf8"));
}
