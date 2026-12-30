# テンプレート仕様

スライドは 1280×720px（16:9）。テンプレートは配置を、テーマは色、フォント、余白を受け持つ。

## ベースとカスタム

| 種類 | 場所 | 追加、変更する方法 |
|---|---|---|
| ベース | `templates/base/` `themes/base/` | このリポジトリの開発として行う |
| カスタム | `templates/custom/<set-id>/` `themes/custom/` | `slide-template` スキルで、ユーザーと会話しながら行う |

- 形式と検査は共通。デッキのドラフトからは ID だけで指定し、どこにあるかは書かない。
- テンプレートの ID は、ベースとすべてのセットを通して重複できない。テーマの ID も、ベースとカスタムを通して重複できない。重複は検証でエラーにする。
- カスタムのテンプレートは、必ずどれか 1 つのセットに属する（次の節）。

## テンプレートセット

用途ごと（ナレッジ共有、お客様への提案など）に、カスタムのテンプレートをまとめたもの。セットごとに、使うテーマと、一緒に使うベーステンプレートを決める。

```
templates/custom/<set-id>/
├── set.yaml
└── <template-id>/            # template.yaml、template.html、style.css（ベースと同じ）
```

```yaml
version: 1
id: knowledge
name: ナレッジ共有
use_when: 調べた内容を、出典と更新日つきで社内に共有する
theme: default                            # このセットで使うテーマ（ベース、カスタムのどちらも可）
base: [cover, section, closing, bullets]  # 一緒に使うベーステンプレート。all ですべて
```

| キー | 必須 | 説明 |
|---|---|---|
| `id` | ○ | ディレクトリ名と同じにする |
| `name` `use_when` | ○ | セットの名前と用途。`slide-outline` がセットを選ぶときに読む |
| `theme` | ○ | このセットで使うテーマの ID。カスタムのテーマを指定すると、そのテーマはセット専用になる（「セット専用のテーマ」） |
| `base` | ○ | 一緒に使うベーステンプレートの ID の一覧、または `all` |

デッキの `outline.yaml` で `template_set` を指定すると、次のようになる。

- 使えるテンプレートは、セットに属するテンプレートと、`base` に挙げたベーステンプレートだけになる。`layout-designer` はこれだけを候補として読み、`validate` はほかのテンプレートを使ったドラフトをエラーにする
- テーマは、セットの `theme` に固定される。`outline.yaml` には `theme` を書かない

`template_set` を指定しないデッキは、ベーステンプレートだけを使い、`theme` を自由に選ぶ。

`templates <deck>` は、デッキのテーマと、使えるテンプレートの ID と `template.yaml` の場所を表示する。`layout-designer` と `svg-illustrator` は、これで読むテンプレートを決める。

## ベーステンプレート

| ID | 用途 | 主なスロット |
|---|---|---|
| `cover` | 表紙 | `title` `subtitle` `meta` |
| `agenda` | 目次 | `title` `items`（3〜7） |
| `section` | 章の区切り | `number` `title` `lead` |
| `statement` | 1 つの主張を大きく見せる | `title` `body` |
| `bullets` | 要点の列挙。他に合うものがないときに使う | `title` `lead` `points`（2〜5） |
| `text-visual` | 説明と図を左右に並べる | `title` `lead` `points`（1〜4） `visual` |
| `visual-full` | 図が主役 | `title` `lead` `visual` `caption` |
| `compare` | 2 つの対比（前と後、A 案と B 案） | `title` `lead` `left` `right` |
| `cards` | 並列の要素をアイコン付きで見せる | `title` `lead` `cards`（2〜4） |
| `steps` | 手順、時系列 | `title` `lead` `steps`（3〜5） |
| `metrics` | 数値を大きく見せる | `title` `lead` `metrics`（1〜4） |
| `table` | 表 | `title` `lead` `table` |
| `closing` | まとめと次の行動 | `title` `lead` `points`（1〜4） `next_actions`（1〜3） |

各テンプレートの見本は、そのディレクトリの `examples.yaml` に書く。カスタムを含めた全テンプレートの見本を 1 枚の HTML で見比べるときは `gallery` を使う（「テンプレートの一覧」）。

選び方の目安

| 内容の関係 | テンプレート |
|---|---|
| 対比 | `compare` |
| 並列 | `cards` |
| 順序 | `steps` |
| 数値 | `metrics` `table` |
| 構造、仕組み | `visual-full` `text-visual` |
| 主張を 1 つだけ | `statement` |

## template.yaml

```yaml
version: 1
id: text-visual
name: テキスト＋図
use_when: 図で全体像を示しながら、要点を 1〜4 個説明する
avoid_when: 図に細かい文字が多い。その場合は visual-full を使う
roles: [content]
options:
  visual_side:
    values: [left, right]
    default: right
slots:
  title:
    type: text
    required: true
    max_chars: 34
    default_from: title       # outline.yaml のページの title
  lead:
    type: text
    required: false
    max_chars: 52
    default_from: message     # outline.yaml のページの message
  points:
    type: items
    required: true
    min_items: 1
    max_items: 4
    fields:
      text: { type: text, required: true, max_chars: 36 }
  visual:
    type: visual
    required: true
    width: 600
    height: 460
footer:                       # 省略可。下の既定値になる
  page_number: right          # left | center | right | none
  copyright: left             # left | center | right | none
```

`use_when` と `avoid_when` は、`layout-designer` がテンプレートを選ぶときに読む。

`footer` は、スライド下端の余白（`--slide-pad` の帯）に出すものの位置を決める。

- `page_number`: ページ番号。既定は `right`
- `copyright`: `outline.yaml` の `copyright`。既定は `left`。デッキに `copyright` がなければ出さない
- `none` にすると出さない。`page_number` と `copyright` は同じ位置にできない（`none` どうしは可）
- ベースの `cover` は `page_number: none`（©表記は出す）。ほかのベーステンプレートは既定値のまま
- 下端の余白に本文を広げたいテンプレートは、`padding-bottom: var(--footer-space)` まで詰めてよい。`--footer-space` はフッターの高さと間隔から `templates/common/slide.css` で計算している
- 中身は、ビルドが `<footer class="slide-footer">` として差し込む。テンプレートの側では書かない。背景色を変えたテンプレートでは、`style.css` で `.t-<ID> .slide-footer` の文字色だけを変えてよい（ベースの `cover` は `--c-on-primary`）

`max_chars` は全角を 1、半角を 0.5 と数える。`title` と `lead` は、それぞれ 1 行に収まる長さを上限にする。

### examples.yaml

`template.yaml` と同じディレクトリに置く、手で書いた例。任意で、なければ一覧は自動生成の例だけになる。

```yaml
version: 1
template: agenda
examples:
  - id: max                    # 英小文字の kebab-case。テンプレートの中で重複できない
    name: 最大                 # 一覧に出す見出し
    options: { emphasis: left }  # 任意。省略すると既定値
    slots:                     # ドラフトの slots と同じ書き方
      title: 今日の進め方
      items:
        - text: 現状の課題と、その原因
        - text: 解決の方針
        - text: 進め方と費用
  - id: min
    name: 最小
    slots: { ... }
```

- 例の数と名前は自由に決めてよい（最小、最大、よくある使い方など）。
- `slots` は、ドラフトと同じ規則（必須、文字数、項目数、アイコン名）で検査する。
- 例には `outline.yaml` がないので、`default_from` による引き継ぎはしない。表示したいスロットはすべて書く。
- 図のスロットには、図の説明の文を書く（`visual: 3 拠点が別々の表で在庫を管理している図`）。仮枠に、その説明を表示する。省略すると「図の枠 1168×360」のような仮枠になる。
- 書いた例は、`gallery` の一覧で自動生成の例の代わりに並べ、`template-check` で自動生成の例と一緒に検査する。

### 検査

`template-check <template-id>` は、定義から次の 2 種類の例を自動で作り、`options` の全組み合わせで描画して検査する。例を手で書く必要はない。

- 最少: 必須のスロットだけを、最少の項目数と短い文字で埋める
- 上限: すべてのスロットを、最大の項目数と上限の文字数で埋める

どちらの例も、©表記は上限の 40 字で埋める。

`examples.yaml` があれば、書いた例も描画し、`slots` の誤りと同じ項目を検査する。自動生成の例は、`examples.yaml` があっても必ず検査する。書いた例が上限まで埋まっているとは限らないため。

検査するのは、はみ出しと、フッターが本文の要素に重ならないことと、`visual` の枠が `width` `height` で宣言した大きさで描画されること。

描画に使うテーマは、セットのテンプレートならそのセットの `theme`、ベーステンプレートなら `default`。セットのテンプレートは、セットのテーマでしか使われないため。

### テンプレートの一覧

`gallery [--theme <theme-id>]` は、ベースとカスタムの全テンプレートを 1 枚の HTML に並べ、`build/gallery/<theme-id>.html` に出力する。テーマを省略すると `default` を使う。

`gallery --set <set-id>` は、そのセットで使えるテンプレート（セットのテンプレートと `base` に挙げたもの）だけを、セットのテーマで並べ、`build/gallery/set-<set-id>.html` に出力する。`--theme` とは同時に指定できない。

- テンプレートを「ベース」と「セットごと」のまとまりに分けて並べる。セットのまとまりには、名前、ID、`use_when`、テーマを書く
- 先頭に、同じまとまりで分けた目次を置き、テンプレートへ移動できる
- テンプレートごとに、左に名前、ID、`use_when` `avoid_when` `roles` `options` を書き、右に例を縮小して並べる。図は仮枠で表示する
- `examples.yaml` があるテンプレートは、書いた例を書いた順に並べる。誤りがあればエラーを表示し、そのテンプレートは自動生成の例にする
- `examples.yaml` がないテンプレートは、自動生成の例を並べる。上限の例（`options` の全組み合わせ）を見せ、最少の例は開いたときだけ表示する
- 自動生成の例の文章は、項目数と文字数は `template-check` と同じにし、先頭に枠の名前（`【ｔｉｔｌｅ】`、`【ｐｏｉｎｔｓ［２］．ｔｅｘｔ】` のようにスロットの場所を全角で。枠に入らなければ最後の名前だけ、それも入らなければ付けない）を入れる。どの枠に何が入るかを見て分かるようにするため。©表記は「© 2026 Example Inc.」にする

一覧は見比べるためのもので、はみ出しの検査はしない（`template-check` と `theme-check` で行う）。読み込めないテンプレートがあれば、そのエラーを表示し、残りのテンプレートで一覧を作る。

## スロットの型

| 型 | 書き方 |
|---|---|
| `text` | 文字列 |
| `items` | `fields` で定めた項目を持つ要素の配列 |
| `group` | `fields` で定めた項目を持つ 1 つの要素（`compare` の `left` など） |
| `visual` | `{ ref: <visual-id> }` |
| `icon` | Lucide のアイコン名 |
| `table` | `{ columns: [...], rows: [[...], ...] }`。上限は `max_columns` `max_rows` `max_cell_chars` で定める。空のセルは `""` と書く |

`fields` の中にも、同じ型のスロットを書ける（`compare` の `left` に見出しと項目の配列を入れるなど）。

`default_from` のあるスロットを表示したくないときは、ドラフトで `null` を指定する（`required: true` のスロットでは不可）。

## template.html

- Nunjucks で書き、スライド 1 枚の中身だけを出力する。外側の `<section class="slide t-<template-id>">` とフッター（ページ番号、©表記）はビルド側で付ける。フッターの位置は `template.yaml` の `footer` で指定する。
- `slots.<名前>` と `options.<名前>` を参照できる。スロットの値は、ビルド側で型に応じた HTML（書式付きの文字、埋め込み SVG、アイコン）に変換済みなので、`{{ slots.title }}` と書くだけでよい。
- タイトルとリード文は、共通の部品 `{% include "common/header.html" %}` を使う。
- 高さに限りがある領域には `data-fit` 属性を付ける。`check` は、この領域から中身がはみ出していないかを調べる。
- 判断や計算を書かない。条件分岐は、任意のスロットの有無と `options` の切り替えに限る。

## style.css

- セレクターは `.t-<template-id>` の下に限定する。全テンプレート共通のスタイルは `templates/common/slide.css` に書く。
- 色、文字サイズ、余白は必ずテーマの変数を使う。

## テーマ

ベースのテーマは次のとおり。`outline.yaml` の `theme:` で ID を指定する。

| ID | 内容 |
|---|---|
| `default` | 標準。主色は青（`#1d4f91`） |
| `red` | 主色を赤（`#a31621`）にしたもの。主色と近くなるため `--c-accent` を金茶（`#8a5a00`）にしている。ほかは `default` と同じ |

`theme.css` で次の変数を定める。

| 分類 | 変数 |
|---|---|
| 色 | `--c-bg` `--c-surface` `--c-text` `--c-muted` `--c-border` `--c-primary` `--c-on-primary` `--c-accent` `--c-positive` `--c-negative` |
| フォント | `--font-body` `--font-heading` `--font-mono` |
| 文字サイズ | `--fs-display` `--fs-title` `--fs-lead` `--fs-body` `--fs-small` `--fs-caption` |
| 余白、形 | `--sp-1`〜`--sp-6` `--slide-pad` `--radius` |

- 本文は 20px 以上（`--fs-small` が下限）、注記は 14px 以上。
- 文字と背景のコントラスト比は 4.5:1 以上。
- 日本語フォントは Noto Sans JP の Regular と Bold を `themes/fonts/` に同梱し、どの環境でも同じ見た目にする。使う太さは 400 と 700 だけ。
- フォントを追加するときは可変フォントを使わない（理由は `themes/fonts/README.md`）。

### セット専用のテーマ

カスタムのテーマを、どれかのセットが `theme` に指定すると、そのテーマはセット専用になる。

- 使えるのは、そのテーマを指定したセットを使うデッキだけ。`template_set` を指定しないデッキの `theme` には書けない（`validate` のエラー）
- 専用のテーマは、ベーステンプレート全部で収まる必要がない。セットで使うテンプレートで収まればよいので、文字の大きさや余白を用途に合わせて大きく変えられる
- ベースのテーマ（`default` `red`）は、セットが指定しても専用にならない。どのセットにも指定されていないカスタムのテーマも、どのデッキでも使える

`theme-check <theme-id>` は、次を検査する。

- 上の変数がすべて定義されている。色は `#rrggbb`、文字サイズは `px`
- 文字色と背景色の組（`--c-text` と `--c-bg` など 10 組）のコントラスト比が 4.5:1 以上
- 文字サイズの下限（`--fs-caption` は 14px、ほかは 20px）
- フォントが同梱の Noto Sans JP である
- このテーマで使われうるテンプレートを、最少と上限の内容でそのテーマで描画してはみ出さない（`template-check` と同じ検査）

描画するテンプレートは、テーマの種類で決まる。ほかのセットのテンプレートは、このテーマで使われることがないので描画しない。

| テーマ | 描画するテンプレート |
|---|---|
| セット専用のテーマ | 指定したセットのテンプレートと、その `base` に挙げたベーステンプレート |
| それ以外（ベースのテーマ、どのセットにも指定されていないカスタムのテーマ） | ベーステンプレートすべてと、このテーマを指定したセットのテンプレート |

## ベーステンプレートを追加する条件

既存のテンプレートと `options` で表せない「内容の関係」があるときだけ追加する。見た目の違いはテーマで対応する。特定の会社や用途に向けたものはカスタムにする。
