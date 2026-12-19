import { expect, test } from "vitest";
import { loadDeck } from "../src/deck.ts";
import { deckStatus } from "../src/status.ts";
import { copyDeck } from "./helpers.ts";

function statusOf(deck: ReturnType<typeof copyDeck>) {
  const loaded = loadDeck(deck.dir).deck;
  if (!loaded) throw new Error("デッキを読めません");
  return deckStatus(loaded);
}

test("工程 5 まで終わっていれば、次は slide-build", () => {
  const status = statusOf(copyDeck());
  expect(status.next).toBe("slide-build");
  expect(status.steps.filter((s) => !s.done).map((s) => s.skill)).toEqual(["slide-build", "slide-pdf"]);
  expect(status.pages).toEqual([
    { id: "cover", visuals: "not_needed", drafts: ["a"], selected: "a", svg: { done: 0, total: 0 } },
    { id: "current-issue", visuals: "approved", drafts: ["a", "b"], selected: "a", svg: { done: 1, total: 1 } },
    { id: "solution", visuals: "approved", drafts: ["a"], selected: "a", svg: { done: 1, total: 1 } },
  ]);
});

test("終わっていない最初の工程のスキルを案内する", () => {
  const deck = copyDeck();
  deck.remove("pages/solution/svg/unified-data.svg");
  expect(statusOf(deck)).toMatchObject({ next: "slide-svg", pages: [{}, {}, { svg: { done: 0, total: 1 } }] });

  deck.edit("outline.yaml", "selected_draft: a", "selected_draft: null");
  expect(statusOf(deck).next).toBe("slide-layout");

  deck.remove("pages/solution/visuals.yaml");
  const visuals = statusOf(deck);
  expect(visuals.next).toBe("slide-visuals");
  expect(visuals.steps[2]?.remaining).toEqual(["solution"]);

  deck.edit("outline.yaml", "status: approved", "status: draft");
  expect(statusOf(deck).next).toBe("slide-review");
});
