import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { loadDeck, visualFile, type Deck, type DeckPage } from "./deck.ts";
import { iconExists } from "./icons.ts";
import type { Issue } from "./issues.ts";
import { COPYRIGHT_MAX_CHARS, dedicatedSets, deckTemplates, deckTheme, freeThemes, listDirs, listFiles, loadLibrary, type Library } from "./library.ts";
import { countChars } from "./text.ts";
import { checkSlots } from "./slots.ts";
import { checkSvg, MIN_FONT_SIZE, unknownIcon, type SvgInfo } from "./svg.ts";
import type { Draft } from "./types.ts";
import type { YamlFile } from "./yaml-file.ts";

const ASPECT_TOLERANCE = 0.15;
const MAX_SAME_TEMPLATE = 2;

/** デッキ全体を検証する。規則は docs/yaml-spec.md の「検証」を参照。 */
export function validateDeck(dir: string, library: Library = loadLibrary()): Issue[] {
  const { deck, issues } = loadDeck(dir);
  issues.unshift(...library.issues);
  if (!deck) return issues;

  checkOutline(deck, library, issues);
  const theme = deckTheme(deck.outline.data, library);
  const colors = theme === undefined ? undefined : library.themes.get(theme)?.colors;
  const { template_set: set } = deck.outline.data;
  // 存在しないセットを指定したときは、その報告だけにする
  const available = set !== undefined && !library.sets.has(set) ? undefined : deckTemplates(deck.outline.data, library);
  for (const page of deck.pages) checkPage(deck, page, library, colors, available, issues);
  checkRepeatedTemplates(deck, issues);
  return issues;
}

function checkOutline(deck: Deck, library: Library, issues: Issue[]): void {
  const { data, issue } = deck.outline;
  const add = (level: Issue["level"], path: PropertyKey[], message: string) => issues.push(issue(level, path, message));

  if (data.id !== basename(deck.dir)) add("error", ["id"], `ディレクトリ名と同じ "${basename(deck.dir)}" にしてください。`);
  if (data.template_set !== undefined && data.theme !== undefined) {
    add("error", ["template_set"], "template_set と theme は、どちらか一方だけを書いてください。セットを使うなら theme を消してください（テーマはセットの theme になります）。");
  } else if (data.template_set === undefined && data.theme === undefined) {
    add("error", ["theme"], `theme か template_set のどちらかを書いてください。使えるテーマ: ${freeThemes(library).join(", ")}`);
  } else if (data.template_set !== undefined) {
    if (!library.sets.has(data.template_set)) add("error", ["template_set"], notFound("テンプレートセット", data.template_set, library.sets.keys()));
  } else if (!library.themes.has(data.theme!)) add("error", ["theme"], notFound("テーマ", data.theme!, freeThemes(library)));
  else {
    const sets = dedicatedSets(data.theme!, library);
    if (sets.length > 0) {
      add(
        "error",
        ["theme"],
        `テーマ "${data.theme}" はセット専用です。使うには theme を消して template_set: ${sets.join(" か ")} を書いてください。` +
          `セットを使わないなら、ほかのテーマにしてください。使えるテーマ: ${freeThemes(library).join(", ")}`,
      );
    }
  }
  if (data.copyright !== undefined && countChars(data.copyright) > COPYRIGHT_MAX_CHARS) {
    add("error", ["copyright"], `${countChars(data.copyright)} 字あります。${COPYRIGHT_MAX_CHARS} 字以内に短くしてください（全角を 1、半角を 0.5 と数える）。`);
  }
  data.open_questions?.forEach((question, i) =>
    add("warning", ["open_questions", i], `未確認の事項が残っています: ${question}`),
  );

  const ids = new Set<string>();
  data.pages.forEach((page, i) => {
    if (ids.has(page.id)) add("error", ["pages", i, "id"], `ページ ID "${page.id}" が重複しています。別の名前にしてください。`);
    ids.add(page.id);
  });
  data.pages.forEach((page, i) => {
    page.relations?.forEach((relation, r) => {
      const path = ["pages", i, "relations", r, "page"];
      if (relation.page === page.id) add("error", path, "自分自身は指定できません。別のページの ID にしてください。");
      else if (!ids.has(relation.page)) add("error", path, notFound("ページ", relation.page, ids));
    });
    const selected = page.selected_draft;
    const available = deck.pages[i]!.draftIds;
    if (selected !== null && !available.includes(selected)) {
      add("error", ["pages", i, "selected_draft"], notFound("ドラフト", selected, available));
    }
  });

  for (const name of listDirs(join(deck.dir, "pages"))) {
    if (!ids.has(name)) {
      issues.push({
        level: "warning",
        file: join(deck.dir, "pages", name),
        message: "outline.yaml にないページです。ページの ID を変えたなら名前を合わせ、不要なら削除してください。",
      });
    }
  }
}

function checkPage(
  deck: Deck,
  page: DeckPage,
  library: Library,
  colors: ReadonlySet<string> | undefined,
  available: string[] | undefined,
  issues: Issue[],
): void {
  const { visuals } = page;
  const svgs = new Map<string, SvgInfo>();
  const ids = new Set<string>();

  if (visuals) {
    checkPageId(visuals, page, issues);
    visuals.data.visuals.forEach((visual, i) => {
      const at = ["visuals", i];
      if (ids.has(visual.id)) {
        issues.push(visuals.issue("error", [...at, "id"], `図の ID "${visual.id}" が重複しています。別の名前にしてください。`));
        return;
      }
      ids.add(visual.id);
      const file = visualFile(deck, page, visual);
      if (visual.kind === "image") {
        if (!existsSync(file)) {
          issues.push(visuals.issue("error", [...at, "src"], "画像がありません。assets/ に置くか、パスを直してください。"));
        }
        return;
      }
      visual.icons?.forEach((icon, n) => {
        if (!iconExists(icon)) issues.push(visuals.issue("error", [...at, "icons", n], unknownIcon(icon)));
      });
      // テーマが見つからないときは色を判定できない。テーマのエラーを先に直してもらう
      if (!colors || !existsSync(file)) return;
      const { info, issues: found } = checkSvg(file, colors);
      issues.push(...found);
      if (!info) return;
      svgs.set(visual.id, info);
      if (visual.labels) checkLabels(file, visual.labels, info.texts, issues);
    });
  }
  // visuals.yaml が壊れているときは、参照の有無を判定しない
  const visualsKnown = visuals !== undefined || !existsSync(page.visualsFile);

  if (visualsKnown) {
    for (const name of listFiles(join(page.dir, "svg"), ".svg")) {
      if (!ids.has(basename(name, ".svg"))) {
        issues.push({
          level: "warning",
          file: join(page.dir, "svg", name),
          message: "visuals.yaml にない図です。名前を図の ID に合わせるか、不要なら削除してください。",
        });
      }
    }
  }

  for (const [id, draft] of page.drafts) {
    checkPageId(draft, page, issues);
    if (!/^[a-z]$/.test(id)) {
      issues.push({ level: "error", file: draft.file, message: "ファイル名は a.yaml、b.yaml のように英小文字 1 文字にしてください。" });
    }
    const entry = library.templates.get(draft.data.template);
    const usableHere = available ?? [...library.templates.keys()];
    if (!entry) {
      issues.push(draft.issue("error", ["template"], notFound("テンプレート", draft.data.template, usableHere)));
      continue;
    }
    const template = entry.data;
    if (!usableHere.includes(template.id)) {
      const { template_set: set } = deck.outline.data;
      const reason =
        set !== undefined
          ? `テンプレートセット "${set}" では使えません。`
          : `テンプレートセット "${entry.set}" のテンプレートです。使うには outline.yaml の theme を消して template_set: ${entry.set} を書いてください。`;
      issues.push(draft.issue("error", ["template"], `"${template.id}" は${reason}使えるもの: ${usableHere.join(", ") || "なし"}`));
      continue;
    }
    const { role } = page.outline;
    if (!template.roles.includes(role)) {
      const usable = usableHere.filter((id) => library.templates.get(id)!.data.roles.includes(role));
      issues.push(
        draft.issue("error", ["template"], `"${template.id}" は role が ${role} のページでは使えません。使えるもの: ${usable.join(", ") || "なし"}`),
      );
    }
    const result = checkSlots(template, draft.data, page.outline);
    issues.push(...result.problems.map((p) => draft.issue("error", p.path, p.message)));
    if (!visualsKnown) continue;

    for (const use of result.visuals) {
      const visual = visuals?.data.visuals.find((v) => v.id === use.ref);
      if (!visual) {
        issues.push(draft.issue("error", use.path, notFound("図", use.ref, ids)));
        continue;
      }
      const selected = page.outline.selected_draft;
      if (id === selected && visual.kind !== "image" && !existsSync(visualFile(deck, page, visual))) {
        issues.push(draft.issue("warning", use.path, `図 "${use.ref}" の SVG がまだありません。ビルドでは仮枠を表示します。`));
      }
      const svg = svgs.get(use.ref);
      if (svg && (selected === null || id === selected)) checkFit(draft, use, svg, issues);
    }
  }
}

function checkPageId(yaml: YamlFile<{ page: string }>, page: DeckPage, issues: Issue[]): void {
  if (yaml.data.page !== page.outline.id) {
    issues.push(yaml.issue("error", ["page"], `ディレクトリ名と同じ "${page.outline.id}" にしてください。`));
  }
}

function checkFit(
  draft: YamlFile<Draft>,
  use: { path: readonly PropertyKey[]; width: number; height: number },
  svg: SvgInfo,
  issues: Issue[],
): void {
  const slotRatio = use.width / use.height;
  const svgRatio = svg.width / svg.height;
  const size = `枠は ${use.width}×${use.height}、図は ${svg.width}×${svg.height}`;
  if (Math.max(slotRatio / svgRatio, svgRatio / slotRatio) > 1 + ASPECT_TOLERANCE) {
    issues.push(draft.issue("warning", use.path, `図と枠の縦横比が大きく違います（${size}）。枠に合う別の図を作ってください。`));
  }
  const scale = Math.min(use.width / svg.width, use.height / svg.height);
  // 元から小さい文字は SVG 側のエラーになるので、縮小が原因のものだけを警告する
  if (svg.minFontSize !== undefined && svg.minFontSize >= MIN_FONT_SIZE && svg.minFontSize * scale < MIN_FONT_SIZE) {
    issues.push(
      draft.issue("warning", use.path, `枠に合わせて縮小すると、図の文字が ${(svg.minFontSize * scale).toFixed(1)}px になります（${size}）。viewBox を枠に合わせて描き直してください。`),
    );
  }
}

function checkLabels(file: string, labels: string[], texts: string[], issues: Issue[]): void {
  const squash = (s: string) => s.replace(/\s+/g, "");
  const all = squash(texts.join(""));
  const missing = labels.filter((label) => !all.includes(squash(label)));
  const extra = texts.filter((text) => squash(text) && !labels.some((label) => squash(label).includes(squash(text))));
  const warn = (message: string) => issues.push({ level: "warning", file, message });
  if (missing.length > 0) warn(`visuals.yaml の labels にある文字が図にありません: ${missing.join("、")}`);
  if (extra.length > 0) warn(`図の文字が visuals.yaml の labels にありません: ${extra.join("、")}`);
}

function checkRepeatedTemplates(deck: Deck, issues: Issue[]): void {
  let run: DeckPage[] = [];
  const templateOf = (page: DeckPage | undefined) =>
    page?.outline.role === "content" ? page.drafts.get(page.outline.selected_draft ?? "")?.data.template : undefined;
  for (const page of [...deck.pages, undefined]) {
    const template = templateOf(page);
    if (page && template && template === templateOf(run[0])) {
      run.push(page);
      continue;
    }
    if (run.length > MAX_SAME_TEMPLATE) {
      issues.push({
        level: "warning",
        file: deck.outline.file,
        message: `テンプレート "${templateOf(run[0])}" が ${run.length} ページ続いています（${run.map((p) => p.outline.id).join(", ")}）。見せ方を変えられないか検討してください。`,
      });
    }
    run = page && template ? [page] : [];
  }
}

function notFound(kind: string, id: string, available: Iterable<string>): string {
  return `${kind} "${id}" がありません。使えるもの: ${[...available].join(", ") || "なし"}`;
}
