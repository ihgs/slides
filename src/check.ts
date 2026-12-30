import { join } from "node:path";
import { withPage } from "./browser.ts";

export interface Finding {
  level: "error" | "warning";
  page: string;
  draft: string;
  problem: string;
}

/** 描画結果のはみ出しを調べ、スライドごとのスクリーンショットを撮る。 */
export async function checkLayout(
  html: string,
  screenshots: string,
  fileName: (slide: { index: number; page: string; draft: string }) => string,
): Promise<Finding[]> {
  return withPage(html, async (page) => {
    // ドラフト比較では縮小表示しているので、実寸に戻して調べる
    await page.addStyleTag({ content: ":root { --draft-zoom: 1 !important; }" });
    const slides = await page.locator(".slide").all();
    for (const [index, slide] of slides.entries()) {
      const id = (await slide.getAttribute("data-page")) ?? "";
      const draft = (await slide.getAttribute("data-draft")) ?? "";
      await slide.screenshot({ path: join(screenshots, `${fileName({ index, page: id, draft })}.png`) });
    }
    return page.evaluate(findOverflows);
  });
}

/** ブラウザーの中で動く。外側の変数は参照できない。 */
function findOverflows(): Finding[] {
  const TOLERANCE = 1;
  const findings: Finding[] = [];
  const short = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 20);

  for (const slide of document.querySelectorAll<HTMLElement>(".slide")) {
    const page = slide.dataset["page"]!;
    const draft = slide.dataset["draft"] ?? "";
    const add = (problem: string, text = "", level: Finding["level"] = "error") =>
      findings.push({ level, page, draft, problem: problem + (text ? `（「${text}」付近）` : "") });

    let areaOverflowed = false;
    for (const area of slide.querySelectorAll<HTMLElement>("[data-fit]")) {
      const over = Math.max(area.scrollHeight - area.clientHeight, area.scrollWidth - area.clientWidth);
      if (over > TOLERANCE) {
        areaOverflowed = true;
        add(`内容が枠から ${Math.ceil(over)}px はみ出しています。文章を短くするか、項目を減らすか、ページを分けてください。`, short(area.textContent));
      }
    }

    const frame = slide.getBoundingClientRect();
    const texts = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      if (!node.textContent?.trim()) continue;
      // 仮枠の説明文は、図を描けば消える
      if (node.parentElement?.closest(".visual-placeholder")) continue;
      const svg = node.parentElement?.closest("svg");
      // 枠からのはみ出しとして報告済みなら、同じ原因を重ねて報告しない
      if (!svg && areaOverflowed) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const limit = svg ? svg.getBoundingClientRect() : frame;
      // 文字の箱は上下に余白を含むので、見た目の文字より大きい分を差し引く
      const slack = box.height * 0.2;
      const outside =
        box.left < limit.left - TOLERANCE ||
        box.right > limit.right + TOLERANCE ||
        box.top < limit.top - slack ||
        box.bottom > limit.bottom + slack;
      if (outside) {
        add(
          svg
            ? "図の文字が図の範囲からはみ出しています。SVG の文字の位置か長さを直してください。"
            : "文字がスライドの外にはみ出しています。文章を短くしてください。",
          short(node.textContent),
        );
      }
    }

    for (const svg of slide.querySelectorAll<SVGSVGElement>(".visual > svg")) checkOverlaps(svg, add);
    // 枠からのはみ出しが原因なら、同じ原因を重ねて報告しない
    if (!areaOverflowed) checkFooter(slide, add);
  }
  return findings;

  /** ページ番号と©表記に、本文の文字、図、塗りや枠のある要素が重なっていないかを調べる */
  function checkFooter(slide: HTMLElement, add: (problem: string, text?: string) => void): void {
    const footer = slide.querySelector<HTMLElement>(":scope > .slide-footer");
    if (!footer) return;
    const items = [...footer.children].map((el) => ({
      name: el.classList.contains("copyright") ? "©表記" : "ページ番号",
      box: el.getBoundingClientRect(),
    }));
    const hits = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE;
    const reported = new Set<string>();
    const report = (box: DOMRect, label: string) => {
      for (const item of items) {
        if (reported.has(item.name) || !hits(item.box, box)) continue;
        reported.add(item.name);
        add(
          `本文がフッター（${item.name}）に重なっています。下端の余白に要素を置かないよう style.css を直すか、` +
            `template.yaml の footer で位置を変えてください。`,
          label,
        );
      }
    };

    const texts = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      if (!node.textContent?.trim() || footer.contains(node) || node.parentElement?.closest("svg")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) report(box, short(node.textContent));
    }
    for (const el of slide.querySelectorAll<HTMLElement>("*")) {
      if (footer.contains(el) || (el.closest("svg") && !el.matches(".visual > svg"))) continue;
      const style = getComputedStyle(el);
      // 枠線だけの要素は、箱全体ではなく中の文字で判定する
      const painted = el.matches(".visual, .visual > svg, img") || style.backgroundColor !== "rgba(0, 0, 0, 0)";
      if (painted) report(el.getBoundingClientRect(), short(el.textContent));
    }
  }

  /** 図の中で、線や別の文字が文字に重なっている箇所を探す */
  function checkOverlaps(svg: SVGSVGElement, add: (problem: string, text: string, level: "warning") => void): void {
    type Box = { left: number; right: number; top: number; bottom: number };
    const isAfter = (a: Node, b: Node) => !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    const texts = [...svg.querySelectorAll("text")].map((el) => {
      const r = el.getBoundingClientRect();
      // 文字の箱は上下に余白を含むので、見た目の文字の大きさまで縮める
      return { el, label: short(el.textContent), box: { left: r.left + 2, right: r.right - 2, top: r.top + r.height * 0.2, bottom: r.bottom - r.height * 0.2 } };
    });
    const shapes = [...svg.querySelectorAll<SVGGeometryElement>("path, line, polyline, polygon, rect, circle, ellipse")]
      .filter((el) => !el.closest("defs, marker, clipPath"))
      .map((el) => ({ el, style: getComputedStyle(el) }));

    texts.forEach((a, i) => {
      for (const b of texts.slice(i + 1)) {
        const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (width > 0 && height > 0) add(`図の文字「${a.label}」と「${b.label}」が重なっています。位置をずらしてください。`, "", "warning");
      }
    });

    const contains = (outer: DOMRect, inner: Box) =>
      outer.left <= inner.left && outer.right >= inner.right && outer.top <= inner.top && outer.bottom >= inner.bottom;
    const crossed = new Set<Element>();
    for (const { el, style } of shapes) {
      if (style.stroke === "none" && (style.fill === "none" || el.tagName === "line")) continue;
      const matrix = el.getScreenCTM();
      const length = el.getTotalLength();
      if (!matrix || !(length > 0)) continue;
      const steps = Math.min(2000, Math.ceil(length / 4));
      for (let n = 0; n <= steps; n++) {
        const p = el.getPointAtLength((length * n) / steps).matrixTransform(matrix);
        for (const { el: text, box, label } of texts) {
          if (crossed.has(text) || p.x <= box.left || p.x >= box.right || p.y <= box.top || p.y >= box.bottom) continue;
          // 線の上に塗りのある図形を置き、その上に文字を書いていれば読める
          const covered = shapes.some(
            (s) =>
              s.style.fill !== "none" && !/^(path|line|polyline)$/.test(s.el.tagName) &&
              isAfter(s.el, el) && isAfter(text, s.el) && contains(s.el.getBoundingClientRect(), box),
          );
          if (covered) continue;
          crossed.add(text);
          add("図の文字に線や図形の縁が重なっています。位置をずらすか、文字の下に塗りのある札を敷いてください。", label, "warning");
        }
      }
    }
  }
}
