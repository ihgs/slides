# YAML / SVG 仕様

項目の有無、型、書式は `schemas/*.schema.json`（JSON Schema 2020-12）を正とし、`validate` はこれを使って検査する。この文書は意味と使い方を説明する。

| ファイル | スキーマ |
|---|---|
| `outline.yaml` | `outline.schema.json` |
| `visuals.yaml` | `visuals.schema.json` |
| `drafts/*.yaml` | `draft.schema.json` |
| `template.yaml` | `template.schema.json` |
| `set.yaml` | `set.schema.json` |
| `examples.yaml` | `examples.schema.json` |

JSON Schema では表せない規則（ID の参照切れ、テンプレートごとのスロットの内容と文字数、SVG の規則）は、スクリプトで検査する。

## 共通ルール

- キーは英語の snake_case、ID は英小文字の kebab-case。
- ファイルの先頭に `version: 1` を書く。
- 定義にないキーはエラーにする（書き間違いに気づけるようにするため）。
- 本文で使える書式は `**強調**`、`` `コード` ``、改行だけ。HTML は書けない。

## outline.yaml

全体と各ページで「何を伝えるか」を管理する。レイアウトや図のことは書かない。

```yaml
version: 1
id: inventory-renewal
title: 在庫管理システム刷新のご提案
summary: 手作業の在庫照合をなくし、欠品を減らすための刷新計画と費用を示す。
audience: 経営会議の参加者。業務には詳しいが、IT の専門家ではない
goal: 来期予算での刷新着手を承認してもらう
duration_min: 15
tone: 結論型。落ち着いた、結論を先に述べる
theme: default
copyright: © 2026 Example Inc.
status: draft                 # draft | approved
open_questions:
  - 概算費用の根拠資料をもらえるか

pages:
  - id: cover
    role: cover
    title: 在庫管理システム刷新のご提案
    message: 来期の刷新着手を提案する
    summary: 表題、日付、部署名
    selected_draft: a

  - id: current-issue
    role: content
    title: 在庫照合の手作業が欠品の主因になっている
    message: 欠品は担当者の問題ではなく、仕組みの問題である
    summary: 3 つの拠点が別々の表で在庫を管理し、照合が週 1 回に限られている現状を示す
    key_points:
      - 拠点ごとに別の表で管理している
      - 照合は週 1 回の手作業
      - 差異に気づくのは欠品の後
    relations:
      - page: solution
        type: leads_to
        note: ここで挙げた 3 点に、次のページで 1 対 1 で答える
    selected_draft: null

  - id: solution
    role: content
    title: 在庫データを一元化し、照合を自動にする
    message: 3 つの課題は、データの一元化でまとめて解決できる
    summary: 刷新後の仕組みと、課題との対応を示す
    relations: []
    selected_draft: null
```

### 全体の項目

| キー | 必須 | 説明 |
|---|---|---|
| `id` | ○ | デッキのディレクトリ名と同じにする |
| `title` `summary` | ○ | 全体のタイトルと概要 |
| `audience` `goal` | ○ | 想定読者と、読後にどうなってほしいか。レビューの判断基準になる |
| `duration_min` `tone` | | 発表時間、文章の調子。`tone` の先頭には構成スタイル（「見出し型。」など）を書く |
| `template_set` | | 使うテンプレートセットの ID（`docs/templates.md` の「テンプレートセット」）。省略するとベーステンプレートだけを使う |
| `theme` | △ | テーマの ID（ベース、カスタムのどちらも可）。`template_set` を指定しないときは必須、指定するときは書かない（セットのテーマになる）。セット専用のテーマ（`docs/templates.md`）は書けない |
| `copyright` | | 全ページの下端に出す©表記。40 字まで、書式なしの 1 行。省略すると出さない。どこに出すかはテンプレートの `footer` で決まる（`docs/templates.md`） |
| `status` | ○ | ユーザーが構成を承認したら `approved`。承認前は工程 3 に進まない |
| `open_questions` | | ユーザーに未確認の事項。事実や数値が不明なら、作らずにここへ書く |
| `pages` | ○ | 表示順 |

### ページの項目

| キー | 必須 | 説明 |
|---|---|---|
| `id` | ○ | 内容を表す名前。番号は入れない |
| `role` | ○ | `cover` `agenda` `section` `content` `closing` |
| `title` | ○ | ページのタイトル。書き方はデッキの構成スタイル（`tone` の先頭に書く）に従う。標準の見出し型では短い見出しにし、結論は `message` に書く。構成スタイルは `.claude/skills/slide-outline/references/` にある |
| `message` | ○ | このページで伝えたいこと。1 文で 1 つだけ |
| `summary` | ○ | 載せる内容の概要 |
| `key_points` | | 必ず載せる事実や論点 |
| `relations` | | 他のページとの関連 |
| `notes` | | 発表者用のメモ。スライドには表示しない |
| `selected_draft` | ○ | 採用したドラフトの ID。未選択は `null` |

`relations[].type` は次の 4 種類。

| 値 | 意味 |
|---|---|
| `leads_to` | このページの内容を受けて、相手のページへ話が進む |
| `details` | このページは、相手のページを詳しく説明する |
| `supports` | このページは、相手のページの主張の根拠になる |
| `contrasts` | 相手のページと対比する |

関連は片側のページにだけ書く。単に前後に並ぶだけのページには書かない。

## pages/\<page-id\>/visuals.yaml

図の要否と、文字によるイメージ案を管理する。`role` が `content` のページには必ず作る。それ以外のページでは、図を使うときだけ作る。

```yaml
version: 1
page: current-issue
status: draft                 # draft | approved
decision: 3 拠点の分断は文章より図のほうが早く伝わるため、図を使う
visuals:
  - id: siloed-sites
    kind: diagram             # diagram | illustration | image
    purpose: 拠点間でデータがつながっていないことを一目で示す
    description: |
      左に 3 つの拠点を縦に並べ、それぞれに表のアイコンを添える。
      右に本部を置き、各拠点から点線の矢印を引く。
      矢印の途中に「週 1 回・手作業」の札を付ける。
    labels: [東京倉庫, 大阪倉庫, 福岡倉庫, 本部, 週 1 回・手作業]
    icons: [warehouse, sheet, building-2]
    aspect: landscape         # landscape | square | portrait
    alt: 3 つの倉庫の在庫表が、週 1 回の手作業で本部に集約されている図
```

| キー | 必須 | 説明 |
|---|---|---|
| `status` | ○ | ユーザーがイメージ案を承認したら `approved` |
| `decision` | ○ | 図を使う、または使わない理由 |
| `visuals` | ○ | 図が不要なら `[]` |
| `kind` | ○ | `diagram` は関係や流れの図、`illustration` は概念を表す絵、`image` はユーザーが用意した画像 |
| `purpose` | ○ | 図が `message` にどう役立つか。書けないなら、その図は不要 |
| `description` | △ | 描く内容と配置。`image` では不要 |
| `labels` | | 図に入れる文字。SVG 内の文字がこれと一致するか検査する |
| `icons` | | 使うアイコンの候補（Lucide の名前） |
| `aspect` | ○ | 望ましい縦横比。テンプレートを選ぶ手がかりにする |
| `src` | △ | `image` のときだけ必須。`assets/` からの相対パス |
| `alt` | ○ | 図の代替テキスト |

## pages/\<page-id\>/drafts/\<draft-id\>.yaml

テンプレートの選択と、枠（スロット）に入れる内容を管理する。ドラフト ID は `a`, `b`, `c` … とする。

```yaml
version: 1
page: current-issue
concept: 図を主役にして、分断の様子を直感的に見せる案
template: text-visual
options:
  visual_side: right
slots:
  points:
    - text: 拠点ごとに**別の表**で管理している
    - text: 照合は**週 1 回**の手作業
    - text: 差異に気づくのは欠品の後
  visual:
    ref: siloed-sites
```

| キー | 必須 | 説明 |
|---|---|---|
| `concept` | ○ | この案の狙い。ユーザーが案を比べるときに表示する |
| `template` | ○ | テンプレートの ID（ベース、カスタムのどちらも可） |
| `options` | | テンプレートが定める切り替え |
| `slots` | ○ | テンプレートが定める枠の内容 |

- `title` と `lead` の枠は、省略すると `outline.yaml` の `title` と `message` が入る。同じ文を二重に管理しないため、変えたいときだけ書く。
- ドラフトを複数出すときは、言い回しではなく見せ方を変える（図が主役の案、数字が主役の案など）。
- 通常は 1 ページ 1 案。重要なページや、ユーザーが求めたページは 2〜3 案にする。
- 採用しなかった案も残す。後から戻せるようにするため。

スロットの型は `docs/templates.md` を参照。

## SVG

- `viewBox` は、使用するテンプレートの枠の寸法に合わせる。`width` と `height` は書かない。
- 使える要素は `svg` `g` `defs` `title` `desc` `path` `rect` `circle` `ellipse` `line` `polyline` `polygon` `text` `tspan` `use` `marker` `clipPath` `linearGradient` `radialGradient` `stop` だけ。
- 色は `var(--c-primary)` などテーマの変数、`none`、`currentColor`、`url(#id)` だけを使う。
- 文字は `<text>` で書き、`font-size` を必ず指定して 16 以上にする。長い文は入れず、本文の側に書く。
- `style` 属性、`font-family` 属性、`on` で始まる属性は使わない。
- アイコンは次のように参照する。ビルド時に Lucide の SVG に展開する。パスは自分で描かない。

```xml
<use href="icon:warehouse" x="40" y="60" width="48" height="48"/>
```

- `<use>` で参照できるのは、アイコンと同じ SVG 内の `#id` だけ。
- `id` 属性は、他の図と衝突しないようビルド時に接頭辞を付ける。

1 つの図を寸法の違う枠で使う場合は、縦横比を保って枠内に収める。縦横比が大きく違うときは検証で警告するので、別の図として作り直す。

## 検証

`validate` がエラーにするもの

- 必須項目の不足、型の誤り、未定義のキー
- 存在しない ID への参照（`relations`、`selected_draft`、`template`、`ref`、`icons`、`theme`、`template_set`、`set.yaml` の `theme` と `base`）
- `template_set` と `theme` を両方書いた、またはどちらも書いていない
- `theme` に、セット専用のテーマを書いた
- ドラフトのテンプレートが、デッキで使えるもの（セットのテンプレートと `base` に挙げたもの。セットがなければベースだけ）に含まれていない
- ID とファイル名、ディレクトリ名の不一致
- 文字数や項目数がテンプレートの上限を超えている
- ページの `role` が、テンプレートの `roles` に含まれていない
- テンプレートの `footer` で、`page_number` と `copyright` が同じ位置になっている
- SVG の規則違反

`validate` が警告にするもの

- 採用したドラフトの SVG がまだない（ビルドでは仮枠を表示する）
- `labels` と SVG 内の文字の不一致
- 図と枠の縦横比の大きな違い（15% 超。案を選んだ後は、選んだ案だけを調べる）
- 枠に合わせて縮小した結果、図の文字が 16px 未満になる
- `outline.yaml` にないページのディレクトリや、`visuals.yaml` にない SVG が残っている
- `open_questions` が残っている
- 同じ `content` テンプレートが 3 ページ以上続いている

`build` は、検証でエラーがあると止まる。`check` と `pdf` は、毎回ビルドからやり直す。

`build --drafts` は全ページの全ドラフトを並べた `drafts.html` を、`check --drafts` はそのはみ出し検査とドラフトごとのスクリーンショットを作る。

`check` は、はみ出しと、フッター（ページ番号、©表記）が本文の要素に重なっていることをエラーに、図の中で線や別の文字が文字に重なっている箇所を警告にする。線と文字の間に塗りのある図形（札など）を挟めば、重なりとして扱わない。

`check --page <ページ ID>` は、そのページだけを `build/pages/<ページ ID>/` に出力して調べる。ほかのページのエラーは無視するので、図を並列で描いている途中でも使える。進み具合の記録には影響しない。

`pdf` は、次のどれかが残っていると止まる。

- `selected_draft` が `null` のページ
- SVG が未作成の図
- `check` で見つかったはみ出し
