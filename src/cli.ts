import { deckDir, loadDeck } from "./deck.ts";
import { searchIcons } from "./icons.ts";
import { formatIssue, type Issue } from "./issues.ts";
import { deckStatus, formatStatus } from "./status.ts";
import { validateDeck } from "./validate.ts";

const USAGE = `使い方: npm run slide -- <コマンド>

  validate <deck>        YAML / SVG を検証する
  status <deck>          各ページの進み具合を表示する
  icons <英語の検索語>    アイコンを探す

<deck> は decks/ の中のデッキ ID、またはディレクトリのパス`;

const MAX_ICONS = 40;

function printIssues(issues: Issue[]): number {
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  for (const issue of [...errors, ...warnings]) console.log(`${formatIssue(issue)}\n`);
  console.log(`エラー ${errors.length} 件、警告 ${warnings.length} 件`);
  return errors.length > 0 ? 1 : 0;
}

function main([command, ...args]: string[]): number {
  const [target] = args;
  if (!command || !target) {
    console.error(USAGE);
    return 1;
  }
  switch (command) {
    case "validate":
      return printIssues(validateDeck(deckDir(target)));
    case "status": {
      const { deck, issues } = loadDeck(deckDir(target));
      if (issues.length > 0) printIssues(issues);
      if (deck) console.log(formatStatus(deck, deckStatus(deck)));
      return deck && issues.length === 0 ? 0 : 1;
    }
    case "icons": {
      const found = searchIcons(args);
      for (const { name, tags } of found.slice(0, MAX_ICONS)) console.log(`${name}  (${tags.join(", ")})`);
      if (found.length > MAX_ICONS) console.log(`ほか ${found.length - MAX_ICONS} 件。検索語を足して絞り込めます。`);
      if (found.length === 0) console.log("見つかりません。別の英単語で探してください。");
      return 0;
    }
    default:
      console.error(USAGE);
      return 1;
  }
}

process.exitCode = main(process.argv.slice(2));
