import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

/** HTML をブラウザーで開いて処理する。読み込めないファイルや外部参照があればエラーにする。 */
export async function withPage<T>(htmlPath: string, action: (page: Page) => Promise<T>): Promise<T> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
    });
    const failed = new Set<string>();
    page.on("requestfailed", (request) => failed.add(request.url()));
    await page.route(/^(https?|wss?):/, (route) => route.abort());

    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);

    if (failed.size > 0) {
      throw new Error(
        `${htmlPath}: 読み込めない参照があります。パスを確認してください（外部 URL は使えません）。\n` +
          [...failed].map((url) => `  - ${url}`).join("\n"),
      );
    }
    return await action(page);
  } finally {
    await browser.close();
  }
}
