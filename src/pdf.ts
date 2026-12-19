import { SLIDE_HEIGHT, SLIDE_WIDTH, withPage } from "./browser.ts";

/** HTML を PDF にする。読み込めないファイルや外部参照があれば、PDF を作らずにエラーにする。 */
export async function htmlToPdf(htmlPath: string, pdfPath: string): Promise<void> {
  await withPage(htmlPath, (page) =>
    page.pdf({
      path: pdfPath,
      width: `${SLIDE_WIDTH}px`,
      height: `${SLIDE_HEIGHT}px`,
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    }),
  );
}
