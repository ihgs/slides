import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Issue } from "./issues.ts";
import { listFiles } from "./library.ts";
import { ROOT } from "./paths.ts";
import { draftSchema, outlineSchema, visualsSchema } from "./schemas.ts";
import type { Draft, Outline, OutlinePage, Visual, Visuals } from "./types.ts";
import { readYaml, type YamlFile } from "./yaml-file.ts";

export interface DeckPage {
  dir: string;
  outline: OutlinePage;
  visuals: YamlFile<Visuals> | undefined;
  visualsFile: string;
  /** 検証に通らなかったドラフトは含まない */
  drafts: Map<string, YamlFile<Draft>>;
  draftIds: string[];
}

export interface Deck {
  dir: string;
  outline: YamlFile<Outline>;
  pages: DeckPage[];
}

/** デッキの ID か、ディレクトリのパスを受け取る。 */
export function deckDir(nameOrPath: string): string {
  const byId = join(ROOT, "decks", nameOrPath);
  return /^[a-z0-9-]+$/.test(nameOrPath) && existsSync(byId) ? byId : resolve(nameOrPath);
}

/** デッキの YAML をすべて読む。outline.yaml が読めなければ deck は undefined。 */
export function loadDeck(dir: string): { deck?: Deck; issues: Issue[] } {
  const { value: outline, issues } = readYaml(join(dir, "outline.yaml"), outlineSchema);
  if (!outline) return { issues };

  const pages = outline.data.pages.map((page): DeckPage => {
    const pageDir = join(dir, "pages", page.id);
    const visualsFile = join(pageDir, "visuals.yaml");
    let visuals: YamlFile<Visuals> | undefined;
    if (existsSync(visualsFile)) {
      const result = readYaml(visualsFile, visualsSchema);
      issues.push(...result.issues);
      visuals = result.value;
    }
    const drafts = new Map<string, YamlFile<Draft>>();
    const draftIds = listFiles(join(pageDir, "drafts"), ".yaml").map((name) => basename(name, ".yaml"));
    for (const id of draftIds) {
      const result = readYaml(join(pageDir, "drafts", `${id}.yaml`), draftSchema);
      issues.push(...result.issues);
      if (result.value) drafts.set(id, result.value);
    }
    return { dir: pageDir, outline: page, visuals, visualsFile, drafts, draftIds };
  });
  return { deck: { dir, outline, pages }, issues };
}

/** 図の実体（SVG か、ユーザーが用意した画像）のパス */
export function visualFile(deck: Deck, page: DeckPage, visual: Visual): string {
  return visual.kind === "image" ? join(deck.dir, "assets", visual.src) : join(page.dir, "svg", `${visual.id}.svg`);
}

