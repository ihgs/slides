# ロードマップ

先にスクリプト部分（手書きの YAML から PDF まで）を完成させ、その後にスキルとエージェントを載せる。出力に問題があったとき、原因がスクリプトかプロンプトかを切り分けられるようにするため。

**現在: M7（`slide-template` のユーザーの試用待ち）。M5 と M6 は、実際の題材での通しが残っている。M0 はコンテナの作り直しの確認だけが残っている**

## 設計

- [x] 構成案、YAML 仕様、テンプレート仕様、開発プロセスの初版
- [x] 未決事項の決定（下の「決定事項」）
- [x] 工程ごとに分けたスキル構成に合意する

## M0 土台

- [x] git リポジトリの初期化、`package.json`、TypeScript、vitest の設定
- [x] devcontainer で Chromium の依存ライブラリを自動導入する
- [x] 日本語フォントの同梱
- [x] 試作: 日本語と埋め込み SVG を含む HTML 1 枚を PDF にする（`examples/spike/`）
- [ ] コンテナを作り直し、`npm test` が通ることを確認する

完了条件: コンテナを作り直しても、試作の PDF が文字化けせず出力される。

## M1 スキーマと検証

- [x] `outline` `visuals` `draft` `template` の JSON Schema
- [x] SVG の検査
- [x] `validate` と `status`（工程 1〜5 の進み具合を判定する）
- [x] `examples/decks/` に手書きのサンプル

完了条件: サンプルが検証を通り、誤った例では直し方の分かるエラーが出る。

## M2 手書き YAML から PDF まで

- [x] `default` テーマ
- [x] `red` テーマ（主色が赤。M7 の後に追加）
- [x] `show` コマンド（M7 の後に追加。構成案と図のイメージ案、ドラフトの比較、全体をブラウザーで見るローカルサーバー）
- [x] テンプレート 3 種（`cover` `bullets` `text-visual`）
- [x] `build` `check` `pdf`
- [x] `status` を工程 6 以降に対応させる
- [x] `icons` 検索（M1 で実装）
- [x] アイコンの展開

完了条件: サンプルの PDF をユーザーが見て、見た目の方向性に合意する。

## M3 テンプレートの拡充とドラフト比較

- [x] 残り 10 種のテンプレートと、その見本デッキ（`examples/decks/template-gallery`）
- [x] `template-check` と、`custom/` からの読み込み
- [x] `gallery`（M7 の後に追加。ベースとカスタムの全テンプレートを 1 枚の HTML に並べる）
- [x] `build --drafts` による比較表示と、図の仮枠
- [x] 各テンプレートの文字数上限を実測で決める

完了条件: 全テンプレートが、最少の例と上限の例で `check` を通る。

## M4 構成づくり（工程 1〜2）

- [x] `slide-rules.md`
- [x] `slide-outline` `slide-review` と `outline-reviewer`
- [x] `examples/briefs/` に性格の違う依頼文を 3 つ（提案、報告、勉強会）
- [x] 依頼文での動作確認（提案と報告は承認まで、勉強会はレビューまで）
- [x] ユーザーによる試用

完了条件: 3 つの依頼文から、会話を通じてユーザーが納得できる `outline.yaml` ができる。

## M5 図とレイアウト（工程 3〜6）

スキルを 1 つずつ作り、ユーザーに試してもらってから次へ進む。

- [x] `slide-visuals` と `visual-planner`（提案、報告、勉強会の 3 件で動作確認済み。提案と勉強会は承認まで）
- [x] `slide-visuals` をユーザーが確認
- [x] `slide-layout` と `layout-designer`（提案と勉強会の 2 件で、案の選択まで動作確認済み）
- [x] `slide-layout` をユーザーが確認
- [x] `slide-svg` と `svg-illustrator`（提案と勉強会の 2 件、計 6 点の図で、描画と修正まで動作確認済み）
- [x] 1 ページだけの検査（`check --page`）と、図の文字の重なり検査
- [x] `slide-svg` をユーザーが確認
- [x] `slide-svg` は全体の `check` を実行せず、`slide-build` が `status` の「HTML の生成と検査」を完了にする
- [x] `slide-build` と `slide-checker`（提案と勉強会の 2 件で、検査、点検、指摘の反映まで動作確認済み）
- [ ] ユーザーによる `slide-build` の試用

完了条件: 承認済みの構成から、YAML や SVG をユーザーが手で直すことなく HTML まで到達する。

## M6 修正と仕上げ（工程 7〜8）

- [x] `slide-refine` `slide-pdf`（提案と勉強会の 2 件で、修正、確定、未確認事項の確認、PDF 化まで動作確認済み）
- [ ] ユーザーによる `slide-refine` `slide-pdf` の試用
- [ ] 実際の題材で最初から最後まで通し、見つかった問題を直す

完了条件: 実際に使えるスライドの PDF が 1 本できる。

## M7 カスタムテンプレート

- [x] `slide-template`
- [x] `theme-check`（色のコントラスト、文字サイズ、全テンプレートの上限での描画）
- [x] 動作確認: テンプレート `step-details` とテーマ `forest` を会話で作り、デッキに適用して `/slide-layout` の案に使った。ベースのファイルは変更されていない
- [ ] ユーザーによる `slide-template` の試用

完了条件: ベースを変更せずに、会話だけで追加したテンプレートとテーマが使える。

## M7 の後の追加: フッター

- [x] 仕様（`outline.yaml` の `copyright`、`template.yaml` の `footer`）
- [x] スキーマ、`src/types.ts`、テスト
- [x] ビルド（フッターの差し込み、表紙の番号をテンプレートの設定に移す）
- [x] 検査（フッターと本文の重なり、`template-check` の例への©表記）
- [x] `examples/` の更新と目視確認（`template-gallery` に©表記を入れた）
- [x] `slide-template` スキルに `footer` の説明を追加
- [x] 出典つきのカスタムテンプレート（`*-src` `sources-list`）の出典欄を©表記の上に移した。下端の余白は `--footer-space` まで詰め、文字数と項目数の上限は変えていない。`copilot-automation-guide` に©表記を入れた複製で `check` が通ることを確認した

## M7 の後の追加: テンプレートセット

- [x] 仕様（`set.yaml`、`outline.yaml` の `template_set`）
- [x] スキーマ（`set.schema.json`、`outline` の `template_set`）、`src/types.ts`、テスト
- [x] 読み込み（`templates/custom/<set-id>/`）と `validate`（使えるテンプレート、テーマの固定）
- [x] `build` `check` `gallery --set` のテーマの解決、`templates <deck>` コマンド
- [x] 今のカスタムテンプレート 11 個を `knowledge` セットに移し、`copilot-automation-guide` に `template_set: knowledge` を書く
- [x] スキルとエージェント（`slide-outline` でセットを選ぶ、`layout-designer` と `svg-illustrator` は `templates <deck>` で読む先を決める、`slide-template` でセットを作る）
- [ ] スキルとエージェントの動作確認（新しいセットを `slide-template` で作り、デッキに適用して `slide-layout` の案を出す）

## M7 の後の追加: テンプレートの例（examples.yaml）

- [x] 仕様
- [x] スキーマ、`src/types.ts`、読み込みと検査（`template-check`）、`gallery` での表示、テスト
- [x] ベーステンプレート 13 個の `examples.yaml`（最小と最大）
- [x] `slide-template` スキルで、カスタムのテンプレートにも例を書く
- [x] `knowledge` セットの 11 個の `examples.yaml`（最小と最大）
- [x] 見本デッキ `examples/decks/template-gallery` を廃止し、見本を `examples.yaml` と `gallery` に一本化した（全ベーステンプレートに `examples.yaml` があることをテストで確かめる）。PDF 化の試作 `examples/spike/` は `tests/fixtures/spike/` に移した

## M7 の後の追加: セットのテーマでの検査とセット専用のテーマ

- [x] 仕様（`template-check` はセットのテンプレートをセットのテーマで描画する。セットが指定したカスタムのテーマはセット専用にし、`theme-check` はそのセットで使うテンプレートだけを描画する。セットを使わないデッキでは専用のテーマを `validate` のエラーにする）
- [x] テスト、`src/library.ts`（`dedicatedSets` `freeThemes` `themeTemplates`）、`template-check` `theme-check` `validate`
- [x] `slide-template` スキル、README の説明
- [x] 動作確認: `slide-template` でテンプレートセット `report`（調査報告書、9 テンプレート）とセット専用のテーマ `report` を作り、`template-check` と `theme-check` が通ることを確かめた（試作のため、確かめた後にセットは削除した）。ベースのテーマは 13 個すべてで検査を続ける

## 決定事項

| 内容 | 決定 |
|---|---|
| SVG 生成とレイアウト決定の順序 | レイアウトを先にする |
| スキルの分け方 | 工程ごとに分け、工程ごとにユーザーと会話する |
| テンプレートと見た目 | まず汎用のベースだけを作る。カスタムは後から `slide-template` スキルで追加する |
| 使い方の範囲 | まずこのリポジトリ内で使う。プラグイン化はひととおり完成した後に検討する |

## 後回しにするもの

- YAML の数値からのグラフ描画
- PowerPoint 形式での出力
- 構成を変えた後に、影響を受けるドラフトを自動で検出する仕組み
- 発表者用の画面
