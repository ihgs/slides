/** SVG 用の小さな XML パーサー。DOCTYPE、CDATA、独自の実体参照は受け付けない。 */
export interface XmlElement {
  type: "element";
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  line: number;
}
export type XmlNode = XmlElement | { type: "text"; text: string };

export class XmlError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function parseXml(source: string): XmlElement {
  let pos = 0;
  const lineAt = (index: number) => source.slice(0, index).split("\n").length;
  const fail = (message: string, at = pos): never => {
    throw new XmlError(message, lineAt(at));
  };
  const eat = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = pos;
    const match = pattern.exec(source);
    if (match) pos = pattern.lastIndex;
    return match;
  };
  const decode = (raw: string, at: number): string =>
    raw.replace(/&([^;\s]*);?/g, (whole: string, name: string) => {
      const number = /^#(?:x([0-9a-f]+)|(\d+))$/i.exec(name);
      const code = number ? (number[1] ? parseInt(number[1], 16) : Number(number[2])) : undefined;
      const char = code !== undefined ? (code <= 0x10ffff ? String.fromCodePoint(code) : undefined) : ENTITIES[name];
      if (char === undefined || !whole.endsWith(";")) {
        return fail(`"${whole}" は使えません。& は &amp; と書いてください。`, at);
      }
      return char;
    });

  eat(/\ufeff?\s*(<\?xml[^>]*\?>)?/y);
  let root: XmlElement | undefined;
  const stack: XmlElement[] = [];

  while (pos < source.length) {
    const start = pos;
    if (eat(/<!--[\s\S]*?-->/y)) continue;

    const textMatch = eat(/[^<]+/y);
    if (textMatch) {
      const parent = stack.at(-1);
      if (parent) parent.children.push({ type: "text", text: decode(textMatch[0], start) });
      else if (textMatch[0].trim()) fail("<svg> の外に文字があります。", start);
      continue;
    }

    const close = eat(/<\/([\w:.-]+)\s*>/y);
    if (close) {
      const open = stack.pop();
      if (open?.name !== close[1]) fail(`</${close[1]}> に対応する開始タグがありません。`, start);
      continue;
    }

    const open = eat(/<([a-zA-Z_][\w:.-]*)/y);
    if (!open) return fail("タグとして読み取れません（DOCTYPE と CDATA は使えません）。", start);
    const element: XmlElement = { type: "element", name: open[1]!, attrs: {}, children: [], line: lineAt(start) };
    for (;;) {
      const attrStart = pos;
      const attr = eat(/\s+([a-zA-Z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y);
      if (!attr) break;
      const name = attr[1]!;
      if (Object.hasOwn(element.attrs, name)) fail(`${name} 属性が重複しています。`, attrStart);
      element.attrs[name] = decode(attr[2] ?? attr[3] ?? "", attrStart);
    }
    const end = eat(/\s*(\/?)>/y);
    if (!end) return fail(`<${element.name}> の属性の書き方が正しくありません。`, start);

    const parent = stack.at(-1);
    if (parent) parent.children.push(element);
    else if (root) fail("最上位の要素は 1 つだけにしてください。", start);
    else root = element;
    if (!end[1]) stack.push(element);
  }
  const unclosed = stack.at(-1);
  if (unclosed) throw new XmlError(`<${unclosed.name}> が閉じられていません。`, unclosed.line);
  return root ?? fail("<svg> がありません。");
}

export function textContent(node: XmlNode): string {
  return node.type === "text" ? node.text : node.children.map(textContent).join("");
}

export function* walk(element: XmlElement, ancestors: XmlElement[] = []): Generator<[XmlElement, XmlElement[]]> {
  yield [element, ancestors];
  for (const child of element.children) {
    if (child.type === "element") yield* walk(child, [...ancestors, element]);
  }
}
