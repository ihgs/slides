# slide-generator

ユーザーと会話しながらスライドを作る、Claude Code のスキルとエージェント、およびそれを支えるスクリプトを開発するリポジトリ。

**このファイルは開発用のルール。** スライドを作る依頼を受けたときは `slide-*` スキルに従い、`src/` `templates/` `themes/` `.claude/` は変更しない。例外として、`slide-template` スキルは `templates/custom/`（テンプレートセット）と `themes/custom/` に書き込む。

## 仕組みの要点

- LLM が書くのは YAML と SVG だけ。HTML と PDF は必ずスクリプトが生成する。生成された HTML は手で直さず、元の YAML / SVG / テンプレートを直して再ビルドする。
- 「何を伝えるか」(`outline.yaml`) と「どう見せるか」(`pages/`) を分ける。
- 1 工程を 1 スキルにする。各スキルはユーザーと会話して合意を得たら止まり、次の工程を自動で始めない。
- ユーザーとの会話はスキル（メインの会話）だけが行う。エージェントはユーザーに質問できないので、判断に迷った点は結果に書いて返す。

## ドキュメント

該当する作業の前に読む。

| ファイル | 内容 | 読むとき |
|---|---|---|
| `docs/architecture.md` | 処理の流れ、スキルとエージェントの分担、ディレクトリ構成、設計判断 | 構成に関わる変更 |
| `docs/yaml-spec.md` | YAML と SVG の仕様 | スキーマ、ビルド、プロンプトの変更 |
| `docs/templates.md` | テンプレートの仕様と一覧 | テンプレート、テーマの変更 |
| `docs/roadmap.md` | マイルストーンと進捗、未決事項 | 作業の開始時と終了時 |

## 技術構成

- Node.js 24 / TypeScript。`.ts` を Node で直接実行し、ビルド工程は持たない（`enum` など型の除去だけで動かない構文は使わない）。
- `yaml`（読み書き）、`ajv`（JSON Schema による YAML の検証）、`nunjucks`（HTML テンプレート）、`playwright`（表示検査と PDF 化）、`lucide-static`（アイコン）、`vitest`（テスト）
- 依存を追加するときは、先にユーザーに理由を説明して了承を得る。

## コマンド

M0〜M3 で順に実装する。実装済みかどうかは `docs/roadmap.md` で確認する。

```bash
npm test                                # 単体テスト
npm run typecheck                       # 型検査
npm run slide -- validate <deck>        # YAML / SVG の検証
npm run slide -- build <deck> [--drafts]  # HTML 生成（--drafts で全ドラフトを並べて表示）
npm run slide -- check <deck> [--drafts]  # はみ出し検査とスクリーンショット
npm run slide -- check <deck> --page <page>  # 1 ページだけ検査（図を描くときに使う）
npm run slide -- pdf <deck>             # PDF 生成
npm run slide -- status [deck]          # 各ページの進み具合（省略でデッキ一覧）
npm run show -- <deck> [--port <port>]  # ブラウザーで見るサーバー（/ 構成案と図のイメージ案、/drafts ドラフトの比較、/slides 全体）
npm run slide -- icons <英語の検索語>    # アイコン検索（bot,user のようにカンマ区切りでまとめて検索）
npm run slide -- template-check <template>  # テンプレート単体の検査
npm run slide -- theme-check <theme>    # テーマの色と文字サイズの検査、見本デッキの描画
npm run slide -- templates <deck>      # デッキのテーマと、使えるテンプレート（template.yaml の場所）
npm run slide -- gallery [--theme <theme> | --set <set>]  # 全テンプレート（--set でそのセットの分）の一覧を 1 枚の HTML に出力
```

## 開発プロセス

1. **範囲を決める** — `docs/roadmap.md` の現在のマイルストーンから着手する項目を選ぶ。マイルストーンを飛ばさない。
2. **仕様を先に直す** — YAML、テンプレート、エージェントの分担が変わるなら、先に `docs/` を更新してユーザーの合意を得る。
3. **スキーマとサンプル** — `schemas/`（JSON Schema）、`src/types.ts`、`examples/` を仕様に合わせる。
4. **テストと実装** — スクリプトはテストを書いてから実装する。
5. **目で確認する** — 見た目に関わる変更は `examples/` をビルドし、スクリーンショットを実際に開いて確認する。テストが通っただけでは完了にしない。
6. **記録する** — `docs/roadmap.md` の進捗を更新する。設計判断を変えたときは `docs/architecture.md` の「設計判断」も直す。

マイルストーンの完了時は、結果を見せてユーザーの確認を得てから次へ進む。

### 変更の種類ごとの完了条件

| 変更 | 完了条件 |
|---|---|
| スキーマ | 正しい例と誤った例の両方のテストがある。`examples/` が検証を通る。`src/types.ts` と `docs/yaml-spec.md` に一致している |
| スクリプト | `npm test` と `npm run typecheck` が通る |
| テンプレート、テーマ | 文字数が最少の例と上限の例の両方で `check` が通り、スクリーンショットを確認した |
| スキル、エージェント | `examples/briefs/` の依頼文で実際に動かし、会話の進み方が共通ルールどおりで、出力が `validate` を通り、内容を読んで確認した |

## 守ること

- 機械的に判定できる規則（必須項目、文字数、ID の参照切れ、はみ出し）はスクリプトで検査する。プロンプトには、判断が必要なことだけを書く。
- 検査エラーには、ファイル、項目、直し方を含める。エージェントがそれを読んで自分で直せるようにするため。
- はみ出しを文字の自動縮小で隠さない。文章を短くするか、ページを分けるか、テンプレートを替える。
- 同じ入力からは同じ HTML が出るようにする。ビルド中に LLM、外部ネットワーク、現在時刻を使わない。
- 色、文字サイズ、余白はテーマの CSS 変数で指定し、テンプレートや SVG に直接書かない。
- スキル、エージェントのプロンプトと `docs/` は日本語、コードの識別子と YAML のキーは英語で書く。
