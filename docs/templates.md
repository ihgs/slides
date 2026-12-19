# テンプレート仕様

スライドは 1280×720px（16:9）。テンプレートは配置を、テーマは色、フォント、余白を受け持つ。

## ベースとカスタム

| 種類 | 場所 | 追加、変更する方法 |
|---|---|---|
| ベース | `templates/base/` `themes/base/` | このリポジトリの開発として行う |
| カスタム | `templates/custom/` `themes/custom/` | `slide-template` スキルで、ユーザーと会話しながら行う |

- 形式と検査は共通。デッキからは ID だけで指定し、どちらにあるかは書かない。
- ID はベースとカスタムを通して重複できない。重複は検証でエラーにする。
- 初期版で用意するのはベースだけ。

## ベーステンプレート

| ID | 用途 | 主なスロット |
|---|---|---|
| `cover` | 表紙 | `title` `subtitle` `meta` |
| `agenda` | 目次 | `title` `items`（3〜7） |
| `section` | 章の区切り | `title` `lead` |
| `statement` | 1 つの主張を大きく見せる | `title` `body` |
| `bullets` | 要点の列挙。他に合うものがないときに使う | `title` `lead` `points`（2〜5） |
| `text-visual` | 説明と図を左右に並べる | `title` `lead` `points`（1〜4） `visual` |
| `visual-full` | 図が主役 | `title` `lead` `visual` `caption` |
| `compare` | 2 つの対比（前と後、A 案と B 案） | `title` `lead` `left` `right` |
| `cards` | 並列の要素をアイコン付きで見せる | `title` `lead` `cards`（2〜4） |
| `steps` | 手順、時系列 | `title` `lead` `steps`（3〜5） |
| `metrics` | 数値を大きく見せる | `title` `lead` `metrics`（1〜4） |
| `table` | 表 | `title` `lead` `table` |
| `closing` | まとめと次の行動 | `title` `points`（1〜4） `next_actions` |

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
    max_chars: 40
    default_from: title       # outline.yaml のページの title
  lead:
    type: text
    required: false
    max_chars: 70
    default_from: message     # outline.yaml のページの message
  points:
    type: items
    required: true
    min_items: 1
    max_items: 4
    fields:
      text: { type: text, required: true, max_chars: 45 }
  visual:
    type: visual
    required: true
    width: 600
    height: 460
```

`use_when` と `avoid_when` は、`layout-designer` がテンプレートを選ぶときに読む。`max_chars` は全角を 1、半角を 0.5 と数える。上の値は仮のもので、実装時に実際の描画で決める。


テンプレートごとに `samples/min.yaml`（文字数も項目数も最少の例）と `samples/max.yaml`（上限の例）を置く。`template-check <template-id>` は、定義の検証と、この 2 つの描画とはみ出し検査を行う。

## スロットの型

| 型 | 書き方 |
|---|---|
| `text` | 文字列 |
| `items` | `fields` で定めた項目を持つ要素の配列 |
| `group` | `fields` で定めた項目を持つ 1 つの要素（`compare` の `left` など） |
| `visual` | `{ ref: <visual-id> }` |
| `icon` | Lucide のアイコン名 |
| `table` | `{ columns: [...], rows: [[...], ...] }`。上限は `max_columns` `max_rows` `max_cell_chars` で定める |

`fields` の中にも、同じ型のスロットを書ける（`compare` の `left` に見出しと項目の配列を入れるなど）。

`default_from` のあるスロットを表示したくないときは、ドラフトで `null` を指定する（`required: true` のスロットでは不可）。

## template.html

- Nunjucks で書き、1 枚分の `<section class="slide">` だけを出力する。ページ番号などの共通部分はビルド側で付ける。
- 自動エスケープを有効にする。本文の書式と SVG の埋め込みは、専用のフィルターを通す。
- 判断や計算を書かない。条件分岐は、任意のスロットの有無と `options` の切り替えに限る。

## style.css

- セレクターは `.t-<template-id>` の下に限定する。
- 色、文字サイズ、余白は必ずテーマの変数を使う。

## テーマ

`theme.css` で次の変数を定める。

| 分類 | 変数 |
|---|---|
| 色 | `--c-bg` `--c-surface` `--c-text` `--c-muted` `--c-border` `--c-primary` `--c-on-primary` `--c-accent` `--c-positive` `--c-negative` |
| フォント | `--font-body` `--font-heading` `--font-mono` |
| 文字サイズ | `--fs-display` `--fs-title` `--fs-lead` `--fs-body` `--fs-caption` |
| 余白、形 | `--sp-1`〜`--sp-6` `--slide-pad` `--radius` |

- 本文は 20px 以上、注記は 14px 以上。
- 文字と背景のコントラスト比は 4.5:1 以上。
- 日本語フォントは Noto Sans JP の Regular と Bold を `themes/fonts/` に同梱し、どの環境でも同じ見た目にする。使う太さは 400 と 700 だけ。
- フォントを追加するときは可変フォントを使わない（理由は `themes/fonts/README.md`）。

## ベーステンプレートを追加する条件

既存のテンプレートと `options` で表せない「内容の関係」があるときだけ追加する。見た目の違いはテーマで対応する。特定の会社や用途に向けたものはカスタムにする。
