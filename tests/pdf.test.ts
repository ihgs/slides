import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { htmlToPdf } from "../src/pdf.ts";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "slide-pdf-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("htmlToPdf", () => {
  test("試作の HTML を、16:9 の 1 ページで Noto Sans JP を埋め込んだ PDF にする", async () => {
    const out = join(dir, "spike.pdf");
    await htmlToPdf(resolve("tests/fixtures/spike/index.html"), out);
    const pdf = (await readFile(out)).toString("latin1");
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    // 1280x720px = 960x540pt
    expect(pdf).toMatch(/\/MediaBox\s*\[0 0 960 540\]/);
    const fonts = [...pdf.matchAll(/\/BaseFont\s*\/(\S+)/g)].map((m) => m[1]);
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) expect(font).toContain("NotoSansJP");
  }, 60_000);

  test("フォントを読み込めないときは、別のフォントで代用せずエラーにする", async () => {
    const html = join(dir, "missing-font.html");
    await writeFile(
      html,
      `<style>@font-face{font-family:X;src:url(none.ttf)}body{font-family:X}</style>日本語`,
    );
    await expect(htmlToPdf(html, join(dir, "x.pdf"))).rejects.toThrow(/none\.ttf/);
  }, 60_000);

  test("外部ネットワークへの参照はエラーにする", async () => {
    const html = join(dir, "external.html");
    await writeFile(html, `<img src="https://example.invalid/a.png">`);
    await expect(htmlToPdf(html, join(dir, "y.pdf"))).rejects.toThrow(/example\.invalid/);
  }, 60_000);
});
