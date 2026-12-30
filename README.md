# slide-generator

ユーザーと会話しながらスライドを作る、Claude Code のスキルとエージェント、およびそれを支えるスクリプトです。

- LLM が書くのは YAML と SVG だけです。HTML と PDF は、スクリプトが毎回同じ結果になるように生成します。
- 「何を伝えるか」（構成案）と「どう見せるか」（図、レイアウト）を分け、工程ごとにユーザーと合意しながら進めます。
- 各ページには、見せ方の案（ドラフト）を複数作れます。

実際の指示例は [docs/prompt-examples.md](docs/prompt-examples.md) を参照してください。工程ごとに、AI への具体的な指示文を載せています。

## 準備

devcontainer で開くと、依存パッケージとブラウザー（Chromium）が自動で入ります。手動で用意する場合は次のとおりです。

```bash
npm ci
npx playwright install --with-deps chromium
```

Node.js 24 が必要です。動作の確認は `npm test` と `npm run typecheck` です。

## スライドを作る

Claude Code をこのフォルダーで開き、次のスキルを順に使います。どれも、ユーザーと会話して合意したところで止まります。次の工程は自動では始まりません。

| 工程 | スキル | 会話で決めること | 出力 |
|---|---|---|---|
| 1 | `/slide-outline` | 目的、読者、話の流れ、各ページで伝えたいこと | `decks/<deck>/outline.yaml` |
| 2 | `/slide-review` | 第三者の目によるレビューへの対応、構成の承認 | 同上（承認済み） |
| 3 | `/slide-visuals` | 図が必要なページと、図のイメージ | `pages/<page>/visuals.yaml` |
| 4 | `/slide-layout` | ページごとの見せ方（案を見比べて選ぶ） | `pages/<page>/drafts/*.yaml` |
| 5 | `/slide-svg` | 図の仕上がり | `pages/<page>/svg/*.svg` |
| 6 | `/slide-build` | 検査と点検で見つかった問題の直し方 | `build/index.html` |
| 7 | `/slide-refine` | 細かい修正（何度でも） | 上記のファイル |
| 8 | `/slide-pdf` | | `build/<deck>.pdf` |

別に、`/slide-template` で、会話しながらカスタムのテンプレート、テーマ、テンプレートセットを追加できます（次の節）。

最初は「〇〇の資料を作って」と話しかけるだけで始まります。工程ごとの指示文の例は [docs/prompt-examples.md](docs/prompt-examples.md) にあります。進み具合は、いつでも次のコマンドで見られます。

```bash
npm run slide -- status              # デッキの一覧
npm run slide -- status <deck>       # 各工程とページの進み具合、次に使うスキル
npm run show -- <deck>               # ブラウザーで、構成案と図の案（ページ ID 付き）、ドラフト、全体を見る
```

## 見た目をそろえる

**テンプレートセット**：ナレッジ共有用、お客様への提案用のように、用途ごとにカスタムのテンプレートをまとめたものです。セットごとに、使うテーマと、一緒に使うベーステンプレートを決めます。

```
templates/custom/<セット ID>/
├── set.yaml           # 名前、用途、テーマ、一緒に使うベーステンプレート
└── <テンプレート ID>/  # template.yaml、template.html、style.css
```

デッキの `outline.yaml` に `template_set: <セット ID>` と書くと、そのセットのテンプレートだけが見せ方の候補になり、テーマはセットのものに固定されます。書かなければ、ベースのテンプレートだけを使い、`theme` でテーマを選びます。セットは `/slide-template` で作れます。今あるのは、出典つきの資料向けの `knowledge` です。

**テンプレートの例**：`template.yaml` と同じフォルダーに `examples.yaml` を置くと、手で書いた例（最小、最大など）が一覧（`gallery`）に見本として並び、`template-check` でも検査されます。置かなければ、項目数と文字数から自動で作った例が並びます。ベースの 13 個と、`knowledge` セットの 11 個には、最小と最大の例があります。

**©表記とページ番号**：`outline.yaml` に `copyright: © 2026 〇〇` と書くと、表紙を含む全ページの下端に出ます。ページ番号は表紙以外に出ます。どちらも、位置はテンプレートの `template.yaml` の `footer` で決まります（既定は、©表記が左、番号が右）。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run slide -- validate <deck>` | YAML と SVG を検証する |
| `npm run slide -- build <deck> [--drafts]` | HTML を生成する（`--drafts` で全ドラフトを並べる） |
| `npm run slide -- check <deck> [--drafts] [--page <page>]` | はみ出しと図の重なりを検査し、スクリーンショットを撮る |
| `npm run slide -- pdf <deck>` | 検査を通ったら PDF にする |
| `npm run slide -- status [deck]` | 進み具合を見る |
| `npm run show -- <deck> [--port <port>]` | ブラウザーで見るサーバーを起動する（Ctrl+C で止める）。`http://localhost:4300/` は構成案と図のイメージ案を並べた表示、`/drafts` は全ドラフトの比較、`/slides` は採用したドラフトでの全体。読み取り専用で、YAML は再読み込みのたびに読み直す |
| `npm run slide -- icons <英語の検索語>` | アイコンを探す（`bot,user` のようにカンマ区切りでまとめて検索） |
| `npm run slide -- template-check <template>` | テンプレート単体を、最少と上限の内容で検査する |
| `npm run slide -- theme-check <theme>` | テーマの色と文字サイズを検査し、そのテーマで使われうるテンプレートで描画を確かめる（セット専用のテーマなら、セットで使うものだけ） |
| `npm run slide -- templates <deck>` | デッキのテーマと、使えるテンプレートの一覧を見る |
| `npm run slide -- gallery [--theme <theme> \| --set <set>]` | ベースとカスタムの全テンプレートを 1 枚の HTML に並べる（`build/gallery/<theme>.html`）。`--set` で、そのセットで使えるものだけをセットのテーマで並べる（`build/gallery/set-<set>.html`） |

`<deck>` は `decks/` の中のフォルダー名です。

## フォルダー構成

```
.claude/        スキル（skills/）、エージェント（agents/）、共通ルール（slide-rules.md）
decks/          ユーザーが作るスライド（outline.yaml、pages/、build/）
templates/      ページの配置（base/ は標準、custom/<セット ID>/ は用途ごとの追加分）
themes/         色、文字サイズ、余白（base/ と custom/）、同梱フォント
schemas/        YAML の JSON Schema
src/            スクリプト（検証、ビルド、検査、PDF 化）
examples/       見本のデッキ、動作確認用の依頼文
docs/           設計と仕様、AI への指示の例
```

## 開発する

開発のルールとプロセスは [CLAUDE.md](CLAUDE.md) にあります。スライドを作るだけなら読む必要はありません。

| ドキュメント | 内容 |
|---|---|
| [docs/architecture.md](docs/architecture.md) | 処理の流れ、スキルとエージェントの分担、設計判断 |
| [docs/yaml-spec.md](docs/yaml-spec.md) | YAML と SVG の仕様、検証の規則 |
| [docs/templates.md](docs/templates.md) | テンプレートとテーマの仕様、一覧 |
| [docs/roadmap.md](docs/roadmap.md) | マイルストーンと進捗 |
