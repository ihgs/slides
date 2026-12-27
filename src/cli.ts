import { join } from "node:path";
import { buildDeck, checkDeck, exportPdf } from "./build.ts";
import { deckTemplates, deckTheme, listDirs, loadLibrary } from "./library.ts";
import { ROOT } from "./paths.ts";
import { deckDir, loadDeck } from "./deck.ts";
import { searchIcons } from "./icons.ts";
import { displayPath, formatIssue, type Issue } from "./issues.ts";
import { serveShow } from "./show.ts";
import { deckStatus, formatStatus } from "./status.ts";
import { buildGallery } from "./gallery.ts";
import { checkTemplate } from "./template-check.ts";
import { checkTheme } from "./theme-check.ts";
import { validateDeck } from "./validate.ts";

const USAGE = `使い方: npm run slide -- <コマンド>

  validate <deck>        YAML / SVG を検証する
  build <deck> [--drafts]  HTML を生成する（--drafts で全ドラフトを並べる）
  check <deck> [--drafts] [--page <page>]
                         HTML を生成し、はみ出しと図の重なりを検査してスクリーンショットを撮る
                         （--page で 1 ページだけを build/pages/ に出力する）
  pdf <deck>             検査を通ったら PDF を生成する
  show <deck> [--port <port>]
                         構成案と図のイメージ案をページごとに並べて、ブラウザーで見る（ローカルサーバーを起動する）
  status [deck]          各ページの進み具合を表示する（省略するとデッキの一覧）
  icons <英語の検索語>    アイコンを探す（a,b,c でまとめて検索）
  template-check <template>  テンプレート単体を、最少と上限の内容で検査する
  theme-check <theme>    テーマの色と文字サイズを検査し、見本のデッキを描画してはみ出しを調べる
  templates <deck>       デッキのテーマと、使えるテンプレート（template.yaml の場所）を表示する
  gallery [--theme <theme> | --set <set>]
                         ベースとカスタムの全テンプレートを 1 枚の HTML に並べる（build/gallery/<theme>.html）
                         （--set でそのセットで使えるものだけを、セットのテーマで並べる。build/gallery/set-<set>.html）

<deck> は decks/ の中のデッキ ID、またはディレクトリのパス`;

const MAX_ICONS = 40;
const MAX_ICONS_PER_QUERY = 10;

function printIssues(issues: Issue[]): number {
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  for (const issue of [...errors, ...warnings]) console.log(`${formatIssue(issue)}\n`);
  console.log(`エラー ${errors.length} 件、警告 ${warnings.length} 件`);
  return errors.length > 0 ? 1 : 0;
}

function finish(issues: Issue[], outputs: string[] | undefined): number {
  const code = printIssues(issues);
  for (const path of outputs ?? []) console.log(`出力: ${displayPath(path)}`);
  if (!outputs) console.log("エラーがあるため、出力しませんでした。");
  return code;
}

async function main([command, ...rest]: string[]): Promise<number> {
  const drafts = rest.includes("--drafts");
  const pageAt = rest.indexOf("--page");
  const page = pageAt >= 0 ? rest[pageAt + 1] : undefined;
  const portAt = rest.indexOf("--port");
  const port = portAt >= 0 ? Number(rest[portAt + 1]) : 4300;
  const themeAt = rest.indexOf("--theme");
  const theme = themeAt >= 0 ? rest[themeAt + 1] : "default";
  const setAt = rest.indexOf("--set");
  const set = setAt >= 0 ? rest[setAt + 1] : undefined;
  const skip = new Set([pageAt, portAt, themeAt, setAt].filter((i) => i >= 0).flatMap((i) => [i, i + 1]));
  const args = rest.filter((arg, i) => arg !== "--drafts" && !skip.has(i));
  const [target] = args;
  if (command === "status" && !target) {
    const decks = listDirs(join(ROOT, "decks"));
    console.log(decks.length > 0 ? decks.join("\n") : "デッキはまだありません。");
    return 0;
  }
  if (command === "gallery") {
    if (theme === undefined || args.length > 0 || (setAt >= 0 && (set === undefined || themeAt >= 0))) {
      console.error(USAGE);
      return 1;
    }
    const { issues, output } = buildGallery(theme, undefined, set === undefined ? {} : { set });
    return finish(issues, output && [output.html]);
  }
  if (themeAt >= 0 || setAt >= 0) {
    console.error(USAGE);
    return 1;
  }
  if (portAt >= 0 && (command !== "show" || !Number.isInteger(port) || port < 0 || port > 65535)) {
    console.error(USAGE);
    return 1;
  }
  if (!command || !target || (pageAt >= 0 && (page === undefined || command !== "check"))) {
    console.error(USAGE);
    return 1;
  }
  switch (command) {
    case "validate":
      return printIssues(validateDeck(deckDir(target)));
    case "build": {
      const { issues, output } = buildDeck(deckDir(target), { drafts });
      return finish(issues, output && [output.html]);
    }
    case "check": {
      const { issues, output } = await checkDeck(deckDir(target), { drafts, ...(page !== undefined && { page }) });
      return finish(issues, output && [output.html, output.screenshots]);
    }
    case "pdf": {
      const { issues, pdf } = await exportPdf(deckDir(target));
      return finish(issues, pdf ? [pdf] : undefined);
    }
    case "show": {
      const { deck, issues } = loadDeck(deckDir(target));
      if (!deck) return printIssues(issues);
      const server = serveShow(deck.dir, port);
      await new Promise((resolve) => server.once("listening", resolve));
      console.log(`http://localhost:${(server.address() as { port: number }).port}/ で表示しています。止めるときは Ctrl+C。`);
      return await new Promise<number>((resolve) => server.once("close", () => resolve(0)));
    }
    case "status": {
      const { deck, issues } = loadDeck(deckDir(target));
      if (issues.length > 0) printIssues(issues);
      if (deck) console.log(formatStatus(deck, deckStatus(deck)));
      return deck && issues.length === 0 ? 0 : 1;
    }
    case "templates": {
      const { deck, issues } = loadDeck(deckDir(target));
      if (!deck) return printIssues(issues);
      const library = loadLibrary();
      const outline = deck.outline.data;
      const setEntry = outline.template_set === undefined ? undefined : library.sets.get(outline.template_set);
      if (outline.template_set !== undefined && !setEntry) {
        console.error(`テンプレートセット "${outline.template_set}" がありません。使えるもの: ${[...library.sets.keys()].join(", ") || "なし"}`);
        return 1;
      }
      console.log(`テーマ: ${deckTheme(outline, library) ?? "（未指定）"}`);
      console.log(`テンプレートセット: ${setEntry ? `${setEntry.data.id}（${setEntry.data.name}）` : "なし（ベースのテンプレートだけを使う）"}`);
      const ids = deckTemplates(outline, library);
      console.log(`使えるテンプレート（${ids.length}）:`);
      const width = Math.max(...ids.map((id) => id.length));
      for (const id of ids) console.log(`${id.padEnd(width)}  ${displayPath(join(library.templates.get(id)!.dir, "template.yaml"))}`);
      return 0;
    }
    case "theme-check": {
      const { issues, output } = await checkTheme(target);
      return finish(issues, output && [output.html]);
    }
    case "template-check": {
      const { issues, output } = await checkTemplate(target);
      return finish(issues, output && [output.html, output.screenshots]);
    }
    case "icons": {
      // カンマ区切りは別々の検索、空白区切りはすべてを含む検索
      const queries = args.join(" ").split(",").map((q) => q.trim()).filter(Boolean);
      const max = queries.length > 1 ? MAX_ICONS_PER_QUERY : MAX_ICONS;
      for (const query of queries) {
        const found = searchIcons(query.split(/\s+/));
        if (queries.length > 1) console.log(`== ${query}`);
        for (const { name, tags } of found.slice(0, max)) console.log(`${name}  (${tags.slice(0, 8).join(", ")})`);
        if (found.length > max) console.log(`ほか ${found.length - max} 件。検索語を足して絞り込めます。`);
        if (found.length === 0) console.log("見つかりません。別の英単語で探してください。");
      }
      return 0;
    }
    default:
      console.error(USAGE);
      return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
