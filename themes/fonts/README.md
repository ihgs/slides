# 同梱フォント

Noto Sans JP（SIL Open Font License 1.1、`OFL.txt`）の Regular (400) と Bold (700)。

[google/fonts](https://github.com/google/fonts/tree/main/ofl/notosansjp) の可変フォントから、太さごとの固定フォントを作った。可変フォントのままでは、PDF に Type 3 形式で埋め込まれ、表示品質が落ちてサイズも増えるため。

```bash
uvx --from fonttools fonttools varLib.instancer 'NotoSansJP[wght].ttf' wght=400 --static --update-name-table -o NotoSansJP-Regular.ttf
uvx --from fonttools fonttools varLib.instancer 'NotoSansJP[wght].ttf' wght=700 --static --update-name-table -o NotoSansJP-Bold.ttf
```
