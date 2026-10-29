import { describe, expect, it } from "@effect/vitest";
import {
  bulletList,
  listItem,
  paragraph,
  privateSection,
  text,
} from "@reintersect/story-doc/testing";
import { HashMap, Option } from "effect";
import { cited } from "./citationFixtures";
import { persistedCitationIndex, refreshCitations } from "./citationIndex";
import { docOf, hiddenInline, P3, SECTION_ANCHOR, TEAM } from "./testFixtures";

const chat = (refId: string) => ({ refKind: "chatMessage", refId });

const NOTHING_PERSISTED = persistedCitationIndex([]);

describe("refreshCitations", () => {
  it("rebuilds every cited block, nested ones included, when nothing is persisted yet", () => {
    const core = docOf(
      cited("p1", "msg1"),
      P3,
      bulletList("l1", listItem("li1", cited("p5", "msg2", "msg3"))),
    );

    expect(refreshCitations(NOTHING_PERSISTED, core).changes).toEqual([
      { blockId: "p1", refs: [chat("msg1")] },
      { blockId: "p5", refs: [chat("msg2"), chat("msg3")] },
    ]);
  });

  it("reports only the blocks whose citations changed or went away", () => {
    const first = refreshCitations(
      NOTHING_PERSISTED,
      docOf(cited("p1", "msg1"), cited("p2", "msg2"), cited("p3", "msg3")),
    );
    const next = refreshCitations(
      first.index,
      docOf(
        cited("p1", "msg1"),
        paragraph("p2", text("Rewritten without a citation")),
        cited("p3", "msg9"),
        cited("p4", "msg4"),
      ),
    );

    expect(next.changes).toEqual([
      { blockId: "p2", refs: [] },
      { blockId: "p3", refs: [chat("msg9")] },
      { blockId: "p4", refs: [chat("msg4")] },
    ]);
  });

  it("removes the rows of a deleted block", () => {
    const first = refreshCitations(NOTHING_PERSISTED, docOf(cited("p1", "msg1"), P3));

    expect(refreshCitations(first.index, docOf(P3)).changes).toEqual([{ blockId: "p1", refs: [] }]);
  });

  it("skips the walk while the core is the one it last indexed", () => {
    const core = docOf(cited("p1", "msg1"));
    const first = refreshCitations(NOTHING_PERSISTED, core);
    const again = refreshCitations(first.index, core);

    expect(again.index).toBe(first.index);
    expect(again.changes).toEqual([]);
  });

  it("checks persisted rows against the loaded core and repairs only the drift", () => {
    const persisted = persistedCitationIndex([
      { blockId: "p1", refKind: "chatMessage", refId: "msg1" },
      { blockId: "gone", refKind: "dmMessage", refId: "dm1" },
      { blockId: "p1", refKind: "notAKind", refId: "x1" },
    ]);

    expect(Option.isNone(persisted.core)).toBe(true);
    expect(HashMap.get(persisted.blocks, "p1")).toEqual(Option.some([chat("msg1")]));
    expect(
      refreshCitations(persisted, docOf(cited("p1", "msg1"), cited("p2", "msg2"))).changes,
    ).toEqual([
      { blockId: "gone", refs: [] },
      { blockId: "p2", refs: [chat("msg2")] },
    ]);
  });

  it("indexes gated content and nothing for hidden anchors", () => {
    const core = docOf(
      paragraph("p1", text("Visible"), hiddenInline("aaaaaaaaaaaaaaaaaaaaaa")),
      SECTION_ANCHOR,
      privateSection({ blockId: "s1", gate: TEAM }, cited("p2", "msg2")),
    );

    expect(refreshCitations(NOTHING_PERSISTED, core).changes).toEqual([
      { blockId: "p2", refs: [chat("msg2")] },
    ]);
  });
});
