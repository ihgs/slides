# アーキテクチャ

## 処理の流れ

1 工程を 1 スキルにし、工程ごとにユーザーと会話して合意してから次へ進む。

| # | スキル | 会話で決めること | 使うエージェント、スクリプト | 出力 | 次へ進む条件 |
|---|---|---|---|---|---|
| 1 | `slide-outline` | 目的、読者、話の流れ、各ページで伝えたいこと | | `outline.yaml` | 構成案がひととおりできた |
| 2 | `slide-review` | 指摘ごとの採否 | `outline-reviewer` | `outline.yaml` の修正 | 構成の承認（`status: approved`） |
| 3 | `slide-visuals` | 図を使うページと、図のイメージ | `visual-planner` | `pages/<page>/visuals.yaml` | イメージ案の承認（`status: approved`） |
| 4 | `slide-layout` | ページごとの見せ方、ドラフトの選択 | `layout-designer`、`build --drafts` | `pages/<page>/drafts/*.yaml` | 全ページのドラフトを選択（`selected_draft`） |
| 5 | `slide-svg` | 図の仕上がり | `svg-illustrator` | `pages/<page>/svg/*.svg` | 採用した図がすべてそろった |
| 6 | `slide-build` | 検査で見つかった問題の直し方 | `build` `check`、`slide-checker` | `build/` | 検査のエラーがない |
| 7 | `slide-refine` | 細かい修正 | 必要に応じて上記すべて | 1〜5 のファイル | ユーザーが確定と言った |
| 8 | `slide-pdf` | | `pdf` | `build/<deck>.pdf` | |

このほかに、工程とは独立した `slide-template` がある。ユーザーと会話しながら、カスタムのテンプレートとテーマを追加する。

工程 4 と 5 は、当初案（SVG → レイアウト）と順序を入れ替えている。理由は「設計判断」の D1。

工程 7 では、直す内容に応じて戻る先を変える。

- 文言だけ → `drafts/*.yaml` を直して再ビルド
- 見せ方 → テンプレートを替える、または新しいドラフトを追加
- 図 → `visuals.yaml` の説明を直してから SVG を描き直す。色や位置などの微修正は SVG を直接直す
- 伝えたいこと、ページの増減 → `outline.yaml` を直し、`relations` でつながるページへの影響も確認する

## スキル

```
.claude/
├── slide-rules.md            # 全スキル共通のルール
├── skills/
│   ├── slide-outline/SKILL.md
│   ├── slide-review/SKILL.md
│   ├── slide-visuals/SKILL.md
│   ├── slide-layout/SKILL.md
│   ├── slide-svg/SKILL.md
│   ├── slide-build/SKILL.md
│   ├── slide-refine/SKILL.md
│   ├── slide-pdf/SKILL.md
│   └── slide-template/SKILL.md
└── agents/
```

共通ルール（`slide-rules.md` に書き、各スキルの最初に読む）

- 始めに `status` コマンドで進み具合を確認する。前の工程が終わっていなければ、その旨を伝え、戻るか続けるかをユーザーに聞く。
- 案を見せて意見をもらい、直す。これをユーザーが納得するまで繰り返す。承認の記録は、ユーザーが明確に了承したときだけ付ける。
- 終わったら、結果の要約と次に使うスキルを案内して止まる。次の工程を自動で始めない。
- 全ページをまとめて進めても、一部のページだけ進めてもよい。
- 前の工程に戻ってよい。承認済みの内容を変えたら承認を外し、影響を受ける後の工程をユーザーに伝える。

### slide-template

1. 作りたいものを聞く。参考の画像や PDF があれば見る。
2. 色やフォントだけの違いならテーマ、配置の違いならテンプレートとして作る。ベースで足りるなら、そう伝える。
3. 近いベースを複製して `templates/custom/` または `themes/custom/` に作る。ベースは変更しない。
4. 文字数が最少の例と上限の例を描画し、ユーザーに見せて直す。テーマは `theme-check` で、色のコントラストと文字サイズを検査し、全テンプレートを上限の内容で描画してはみ出しを調べる。
5. `template-check`（テンプレート）または `theme-check`（テーマ）を通ったら完了。以後、テンプレートは `slide-layout` の候補に加わる。テーマは、ユーザーが了承したデッキの `theme` に指定する。

## エージェント

| エージェント | 入力 | 仕事 | 書き込み先 |
|---|---|---|---|
| `outline-reviewer` | `outline.yaml` | 想定読者の立場で構成を評価する。話の流れ、抜け、重複、1 ページ 1 メッセージ、主張と根拠の対応を見て、重要度つきの指摘と修正案を返す | なし（読み取りのみ） |
| `visual-planner` | `outline.yaml`、対象ページ | 図の要否を判断し、必要ならイメージを文章で説明する | `pages/<page>/visuals.yaml` |
| `layout-designer` | `outline.yaml`、`visuals.yaml`、テンプレート一覧、対象ページ、案の数 | テンプレートを選び、内容を流し込む | `pages/<page>/drafts/` |
| `svg-illustrator` | `visuals.yaml` の 1 件、枠の寸法、テーマ | SVG を 1 点描き、検証を通るまで直す | `pages/<page>/svg/<visual>.svg` |
| `slide-checker` | スクリーンショット、`outline.yaml` | 描画結果を見て、読みにくさ、図と本文の食い違い、伝えたいことが伝わるかを評価する | なし（読み取りのみ） |

運用ルール

- 案を作るのはエージェント、ユーザーと話して直すのはスキル。小さな修正はスキルが直接行い、エージェントを呼び直さない。
- `visual-planner` と `layout-designer` は、最初の案では全ページを 1 回で担当する。図の量やテンプレートの偏りを防ぐには全体を見る必要があるため。20 ページを超える場合は章の単位で分け、先に決まったページの結果を渡す。
- `svg-illustrator` は 1 ページに 1 つ、並列で起動する。図が増えても時間が伸びにくい。仕上がりは `check --page` で確かめ、ほかのページの作業と干渉しない。
- `outline.yaml` を書き換えるのはスキルだけ。並列に動くエージェント同士の書き込み衝突を防ぐため。
- レビューの指摘を自動で反映しない。採否はユーザーが決める。
- エージェントには会話の履歴が渡らない。必要な情報はファイルパスと、ファイルにないユーザーの好みを渡す。

## リポジトリの構成

```
slide-generator/
├── CLAUDE.md
├── docs/
├── .claude/
│   ├── slide-rules.md
│   ├── skills/slide-*/       # 上記の 9 つ
│   └── agents/               # 上記の 5 つ
├── schemas/                  # YAML の JSON Schema
├── src/
│   ├── cli.ts
│   └── ...                   # validate / build / check / pdf / status / show / icons
├── templates/
│   ├── common/               # 共通の部品とスタイル
│   ├── base/<template-id>/
│   │   ├── template.yaml     # 用途、スロット、文字数の上限
│   │   ├── template.html
│   │   └── style.css
│   └── custom/<template-id>/ # 構成は base と同じ
├── themes/
│   ├── fonts/                # 同梱フォント
│   ├── base/<theme-id>/theme.css
│   └── custom/<theme-id>/theme.css
├── examples/
│   ├── decks/                # 検証とビルドのテストに使う完成例
│   └── briefs/               # スキルの動作確認に使う依頼文
└── decks/                    # ユーザーが作るスライド
```

## デッキの構成

```
decks/<deck-id>/
├── outline.yaml              # 何を伝えるか（全ページ）
├── pages/<page-id>/
│   ├── visuals.yaml          # このページで使う図の説明
│   ├── drafts/
│   │   ├── a.yaml            # ドラフト案
│   │   └── b.yaml
│   └── svg/<visual-id>.svg
├── assets/                   # ユーザーが用意した写真、ロゴ
└── build/                    # 生成物。git の管理対象外。フォルダごと渡せば他の環境でも開ける
    ├── index.html
    ├── drafts.html           # 全ドラフトの比較表示
    ├── fonts/ assets/        # フォントと画像の複製
    ├── report.json           # 検査と PDF 化の記録。status が使う
    ├── screenshots/
    ├── pages/<page-id>/      # check --page の出力
    └── <deck-id>.pdf
```

ページの並びは `outline.yaml` の順序だけで決まる。ページ ID に番号を入れないので、並べ替えてもファイル名は変わらない。

## 設計判断

**D1. SVG の生成はレイアウトの決定後に行う。**
図の縦横比と入れられる情報量は、テンプレートの枠で決まる。先に描くと、テンプレートが決まった後に描き直しになりやすい。また、ドラフトを複数出す段階では図を仮枠（説明文を表示した箱）にしておけば、選ばれなかった案の SVG を描かずに済む。

**D2. `outline.yaml` は全ページを 1 ファイルにし、見せ方はページごとに分ける。**
構成は全体を見渡して直すもの、見せ方はページ単位で直すものだから。ページを分けておけば、並列作業と部分的な修正もしやすい。

**D3. 図はドラフトではなくページに属する。**
レイアウトだけが違う案の間で、同じ図を使い回せる。

**D4. スキルは工程ごとに分ける。**
一気に最後まで作らず、工程ごとにユーザーと会話して合意しながら進めるため。工程の切れ目で止まるので、早い段階で方向を直せる。各スキルの指示も短く保てる。

**D5. SVG は HTML に直接埋め込む。**
テーマの色とフォントがそのまま効き、PDF でもベクターのまま残る。

**D6. 数値グラフは LLM に SVG で描かせない。**
棒の長さなどが数値と合わなくなるおそれがある。必要になったら、YAML の数値からスクリプトで描く。初期版では `metrics` と `table` テンプレートで代用する。

**D7. テンプレートとテーマは `base` と `custom` に分ける。**
汎用のベースを保ったまま、ユーザー独自のものを後から足せる。形式と検査は共通なので、ビルド側は両者を区別しない。

**D8. YAML の形式は JSON Schema で定める。**
特定の言語やライブラリに依存せず、エディターの入力補完や他のツールでも同じ定義を使える。

**D9. フッターの文言はデッキで、位置はテンプレートで決める。**
©表記はどのページでも同じなので、`outline.yaml` に 1 回だけ書く。下端に何をどこへ出すかは本文の配置と一緒に決まるので、`template.yaml` の `footer` に持たせる。表紙で番号を出さないのも、ページの役割ではなく `cover` テンプレートの設定として表す。テンプレートに HTML を書かせないので、差し込む位置と重なりの検査をビルド側で一律に扱える。
