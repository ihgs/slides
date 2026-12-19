import { join } from "node:path";
import { withPage } from "./browser.ts";

export interface Finding {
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
    const add = (problem: string, text = "") =>
      findings.push({ page, draft, problem: problem + (text ? `（「${text}」付近）` : "") });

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
  }
  return findings;
}
