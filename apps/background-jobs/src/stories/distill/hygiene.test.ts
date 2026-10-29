import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { Array, HashSet, Option } from "effect";
import {
  block,
  CIRCLE_GATE,
  DEFAULT_EVIDENCE,
  EDITED_AT,
  evidence,
  evidenceMap,
  gatePass,
  passContext,
  titleBlock,
} from "#stories/write/testFixtures";
import { validateUpdate } from "#stories/write/validate/index";
import { STORY_DISTILL_CLEANUP_SUMMARY } from "./doc.ts";
import { citationCleanupOps, STORY_CITATION_CLEANUP_WHY } from "./hygiene.ts";

const DEAD = HashSet.make("a2");

const NONE = HashSet.empty<string>();

const EVIDENCE = evidenceMap([...DEFAULT_EVIDENCE, evidence("a2"), evidence("a3")]);

const cited = (blockId: string, cites: ReadonlyArray<string>, region: "now" | "body" = "body") =>
  block(blockId, { region, sentences: [{ text: `The ${blockId} plan held.`, cites }] });

const heading = (blockId: string, value: string): StoryNodeJson => ({
  type: "heading",
  attrs: { blockId, level: 2 },
  content: [text(value)],
});

describe("citationCleanupOps", () => {
  it("drops citations to removed sources, deletes sentences left uncited and empty blocks", () => {
    const ctx = passContext({
      evidence: EVIDENCE,
      blocks: [
        titleBlock,
        block("n1", {
          region: "now",
          sentences: [
            { text: "The launch moved to Friday.", cites: ["a1", "a2"] },
            { text: "Ana owns the rollout.", cites: ["a2"] },
          ],
        }),
        cited("b1", ["a2"]),
        cited("h1", ["a3"]),
      ],
    });
    const cleanups = citationCleanupOps({ ctx, dead: DEAD, skip: NONE });
    const ops = Array.map(cleanups, ({ op }) => op);
    const checked = validateUpdate(ctx, { ops, summary: STORY_DISTILL_CLEANUP_SUMMARY });

    expect(cleanups).toStrictEqual([
      {
        removed: 2,
        op: {
          kind: "ReviseBlock",
          blockId: "n1",
          why: STORY_CITATION_CLEANUP_WHY,
          overridesHuman: false,
          contradictingEvidence: [],
          paragraphs: [{ sentences: [{ text: "The launch moved to Friday.", cite: ["a1"] }] }],
        },
      },
      {
        removed: 1,
        op: {
          kind: "DeleteBlock",
          blockId: "b1",
          why: STORY_CITATION_CLEANUP_WHY,
          overridesHuman: false,
          contradictingEvidence: [],
        },
      },
    ]);
    expect(checked.ops).toStrictEqual(ops);
    expect(Array.filter(checked.problems, ({ kind }) => kind !== "voice")).toStrictEqual([]);
  });

  it("never touches text a person wrote or edited, or blocks another op already changes", () => {
    const ctx = passContext({
      evidence: EVIDENCE,
      blocks: [
        titleBlock,
        block("p1", { owner: "person", sentences: [{ text: "Ours.", cites: ["a2"] }] }),
        block("r1", { owner: "requested", sentences: [{ text: "Asked.", cites: ["a2"] }] }),
        { ...cited("e1", ["a2"]), lastHumanEditAt: Option.some(EDITED_AT) },
        cited("f1", ["a2"]),
      ],
    });

    expect(citationCleanupOps({ ctx, dead: DEAD, skip: HashSet.make("f1") })).toStrictEqual([]);
  });

  it("cleans a private section with one paragraph in its own gate pass, and skips one with a heading", () => {
    const read = {
      doc: storyDocJson(
        "Launch",
        privateSection(
          { blockId: "s1", gate: CIRCLE_GATE },
          paragraph("s1p", text("The beta shipped.")),
        ),
        privateSection(
          { blockId: "s2", gate: CIRCLE_GATE },
          heading("s2h", "Beta"),
          paragraph("s2p", text("The beta slipped.")),
        ),
      ),
      blocks: [],
      coreSeq: 1,
    };
    const section = (blockId: string) =>
      block(blockId, {
        kind: "privateSection",
        region: "history",
        gate: CIRCLE_GATE,
        sentences: [{ text: "The beta shipped.", cites: ["a2", "a3"] }],
      });
    const ctx = passContext({
      pass: gatePass,
      read,
      evidence: EVIDENCE,
      blocks: [titleBlock, section("s1"), section("s2")],
    });

    expect(
      Array.map(citationCleanupOps({ ctx, dead: DEAD, skip: NONE }), ({ op, removed }) => ({
        op: op.kind,
        blockIds: op.kind === "ReviseBlock" ? [op.blockId] : [],
        removed,
      })),
    ).toStrictEqual([{ op: "ReviseBlock", blockIds: ["s1"], removed: 1 }]);
  });
});
