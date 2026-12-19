import { join } from "node:path";
import { withPage } from "./browser.ts";
import type { Deck } from "./deck.ts";
import type { Issue } from "./issues.ts";

interface Finding {
  page: string;
  text: string;
  problem: string;
}

/** 描画結果のはみ出しを調べ、ページごとのスクリーンショットを撮る。 */
export async function checkLayout(html: string, deck: Deck, screenshots: string): Promise<Issue[]> {
  const findings = await withPage(html, async (page) => {
    const slides = await page.locator(".slide").all();
    for (const [i, slide] of slides.entries()) {
      const id = await slide.getAttribute("data-page");
      await slide.screenshot({ path: join(screenshots, `${String(i + 1).padStart(2, "0")}-${id}.png`) });
    }
    return page.evaluate(findOverflows);
  });
  return findings.map(({ page, text, problem }) => {
    const source = deck.pages.find((p) => p.outline.id === page)!;
    const draft = source.drafts.get(source.outline.selected_draft ?? "");
    return { level: "error", file: draft?.file ?? deck.outline.file, message: `${problem}${text ? `（「${text}」付近）` : ""}` };
  });
}

/** ブラウザーの中で動く。外側の変数は参照できない。 */
function findOverflows(): Finding[] {
  const TOLERANCE = 1;
  const findings: Finding[] = [];
  const short = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 20);

  for (const slide of document.querySelectorAll<HTMLElement>(".slide")) {
    const page = slide.dataset["page"]!;
    const add = (problem: string, text = "") => findings.push({ page, text, problem });

    for (const area of slide.querySelectorAll<HTMLElement>("[data-fit]")) {
      const over = Math.max(area.scrollHeight - area.clientHeight, area.scrollWidth - area.clientWidth);
      if (over > TOLERANCE) {
        add(`内容が枠から ${Math.ceil(over)}px はみ出しています。文章を短くするか、項目を減らすか、ページを分けてください。`, short(area.textContent));
      }
    }

    const frame = slide.getBoundingClientRect();
    const texts = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      if (!node.textContent?.trim()) continue;
      const svg = node.parentElement?.closest("svg");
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
