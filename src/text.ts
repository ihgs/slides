/** 本文の書式記号（**強調** と `コード`）を取り除く。 */
export function stripMarkup(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
}

/** 全角を 1、半角を 0.5 として数える。書式記号と改行は数えない。 */
export function countChars(text: string): number {
  let count = 0;
  for (const char of stripMarkup(text).replace(/\r?\n/g, "")) {
    count += /[\u0020-\u007e\uff61-\uff9f]/.test(char) ? 0.5 : 1;
  }
  return count;
}
