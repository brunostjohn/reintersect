import type { StoryBlockOriginSummary, StoryReadBlock } from "@reintersect/story-doc";
import type { StoryMarkJson, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryEvidenceEntry } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import {
  bulletList,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, Effect, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { indexEvidence, storyDocTitle, toBlockViews } from "#stories/write/blockList";
import { evidence } from "#stories/write/testFixtures";

const PRIVATE = circleStoryGate("team_private");

const STARTED = DateTime.unsafeMake("2026-09-01T09:00:00.000Z");

const EDITED_MS = Date.parse("2026-10-23T10:30:00.000Z");

const WRITER: StoryBlockOriginSummary = {
  owner: "writer",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: "write_1",
};

interface CiteOptions {
  readonly kind?: string;
  readonly quote?: string | null;
  readonly gate?: StoryGate;
}

const provenance = (ref: string, { kind = "post", quote = null, gate }: CiteOptions = {}) =>
  ({
    type: "provenance",
    attrs: {
      sources: [{ kind, ref, quote, ...(gate === undefined ? {} : { gate }) }],
    },
  }) satisfies StoryMarkJson;

const cited = (value: string, ref: string, options: CiteOptions = {}) =>
  text(value, provenance(ref, options));

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const live = (blockId: string): StoryNodeJson => ({
  type: STORY_NODE.live,
  attrs: { blockId, kind: "conversations" },
});

const entry = (blockId: string, overrides: Partial<StoryReadBlock> = {}): StoryReadBlock => ({
  blockId,
  hash: `hash_${blockId}`,
  gate: null,
  origin: WRITER,
  region: "body",
  ...overrides,
});

const viewsOf = (doc: StoryNodeJson, blocks: ReadonlyArray<StoryReadBlock>) =>
  toBlockViews({
    read: { doc, blocks, coreSeq: 1 },
    evidenceIndex: new Map(),
    covered: (gate) => gate === null || gate === PRIVATE,
    audienceGate: null,
    undatedAt: STARTED,
  });

const sentencesOf = (views: ReturnType<typeof viewsOf>, blockId: string) =>
  Option.map(
    Array.findFirst(views.blocks, (view) => view.blockId === blockId),
    ({ sentences }) => sentences,
  );

describe("toBlockViews: History dates", () => {
  const dated = (blockId: string, at: string, until: string | null) => ({
    ...paragraph(blockId, text("The team shipped.")),
    attrs: { blockId, at, until },
  });

  it("reads the date an entry covers from its attrs, including inside a private section", () => {
    const views = viewsOf(
      storyDocJson(
        "Launch",
        marker("rh", "history"),
        dated("h1", "2026-10-03", null),
        dated("h2", "2026-09-01", "2026-09-30"),
        privateSection({ blockId: "s1", gate: PRIVATE }, dated("s1p", "2026-10-05", null)),
      ),
      [
        entry("h1", { region: "history" }),
        entry("h2", { region: "history" }),
        entry("s1", { region: "history", gate: PRIVATE }),
      ],
    );

    expect(
      Array.map(views.blocks, ({ blockId, dated: dates }) => ({
        blockId,
        at: Option.map(Option.fromNullable(dates), ({ at }) => DateTime.formatIsoDateUtc(at)),
        until: Option.flatMap(Option.fromNullable(dates), ({ until }) =>
          Option.map(until, DateTime.formatIsoDateUtc),
        ),
      })),
    ).toStrictEqual([
      { blockId: "h1", at: Option.some("2026-10-03"), until: Option.none() },
      { blockId: "h2", at: Option.some("2026-09-01"), until: Option.some("2026-09-30") },
      { blockId: "s1", at: Option.some("2026-10-05"), until: Option.none() },
    ]);
  });

  it("leaves undated and non-History blocks without a date", () => {
    const views = viewsOf(
      storyDocJson("Launch", paragraph("p1", text("Body.")), dated("p2", "2026-10-03", null)),
      [entry("p1"), entry("p2")],
    );

    expect(Array.map(views.blocks, ({ dated: dates }) => dates)).toStrictEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("toBlockViews", () => {
  it("builds one view per top-level block with its region, kind and sentences", () => {
    const views = viewsOf(
      storyDocJson(
        "Launch",
        paragraph("p0", text("The mobile launch.")),
        privateSection(
          { blockId: "s1", gate: PRIVATE },
          { type: "heading", attrs: { blockId: "s1h", level: 2 }, content: [text("Beta")] },
          paragraph("s1p", text("Beta ships first. QA is ready.")),
        ),
        marker("n1", "now"),
        paragraph("p1", text("The launch moved to Friday. QA signed off.")),
        marker("h1", "history"),
        paragraph("p2", text("The team picked Friday.")),
        live("l1"),
      ),
      [
        entry("p0"),
        entry("s1", { gate: PRIVATE }),
        entry("s1h", { gate: PRIVATE }),
        entry("s1p", { gate: PRIVATE }),
        entry("n1", { region: "now" }),
        entry("p1", { region: "now" }),
        entry("h1", { region: "history" }),
        entry("p2", { region: "history" }),
        entry("l1", { region: "live" }),
      ],
    );

    expect(
      Array.map(views.blocks, ({ blockId, region, gate, kind, sentences }) => ({
        blockId,
        region,
        gate,
        kind,
        sentences: Array.map(sentences, ({ text: sentence }) => sentence),
      })),
    ).toEqual([
      {
        blockId: "p0",
        region: "body",
        gate: null,
        kind: "paragraph",
        sentences: ["The mobile launch."],
      },
      {
        blockId: "s1",
        region: "body",
        gate: PRIVATE,
        kind: STORY_NODE.privateSection,
        sentences: ["Beta", "Beta ships first.", "QA is ready."],
      },
      {
        blockId: "p1",
        region: "now",
        gate: null,
        kind: "paragraph",
        sentences: ["The launch moved to Friday.", "QA signed off."],
      },
      {
        blockId: "p2",
        region: "history",
        gate: null,
        kind: "paragraph",
        sentences: ["The team picked Friday."],
      },
      { blockId: "l1", region: "live", gate: null, kind: STORY_NODE.live, sentences: [] },
    ]);
  });

  it("counts a nested block's text once, on its top-level block", () => {
    const views = viewsOf(
      storyDocJson(
        "Launch",
        bulletList(
          "b1",
          listItem("li1", paragraph("li1p", text("Ship the beta."))),
          listItem("li2", paragraph("li2p", text("Tell support."))),
        ),
      ),
      [entry("b1"), entry("li1"), entry("li1p"), entry("li2"), entry("li2p")],
    );

    expect(Array.map(views.blocks, ({ blockId }) => blockId)).toEqual(["b1"]);
    expect(sentencesOf(views, "b1")).toEqual(
      Option.some([
        { text: "Ship the beta.", cites: [] },
        { text: "Tell support.", cites: [] },
      ]),
    );
  });

  it.each([
    { label: "no origin", origin: null, owner: "person" },
    { label: "a writer block", origin: WRITER, owner: "writer" },
    {
      label: "a writer block without an agent write",
      origin: { ...WRITER, lastAgentWriteId: null },
      owner: "person",
    },
    {
      label: "a writer block a person wrote",
      origin: { ...WRITER, humanAuthored: true },
      owner: "person",
    },
    {
      label: "a requested block",
      origin: { ...WRITER, owner: "requested" as const },
      owner: "requested",
    },
    {
      label: "a requested block a person wrote over",
      origin: { ...WRITER, owner: "requested" as const, humanAuthored: true },
      owner: "person",
    },
    { label: "a person's block", origin: { ...WRITER, owner: "person" as const }, owner: "person" },
  ])("gives $label the owner $owner", ({ origin, owner }) => {
    const views = viewsOf(storyDocJson("Launch", paragraph("p1", text("Hello."))), [
      entry("p1", { origin }),
    ]);

    expect(Array.map(views.blocks, (view) => view.owner)).toEqual([owner]);
  });

  it("keeps the time a person last edited a block", () => {
    const views = viewsOf(storyDocJson("Launch", paragraph("p1", text("Hello."))), [
      entry("p1", { origin: { ...WRITER, lastHumanEditAt: EDITED_MS } }),
    ]);

    expect(Array.map(views.blocks, (view) => view.lastHumanEditAt)).toEqual([
      Option.some(DateTime.unsafeMake(EDITED_MS)),
    ]);
  });

  it("splits gated Now sentences into their own entries and keeps body gating inline", () => {
    const views = viewsOf(
      storyDocJson(
        "Launch",
        paragraph("p0", text("Body text. "), text("Private body.", gateMark(PRIVATE))),
        marker("n1", "now"),
        paragraph(
          "p1",
          cited("The launch moved to Friday. ", "post_1"),
          text(
            "Beta ships first.",
            gateMark(PRIVATE),
            provenance("chat_1", { kind: "chat_message", gate: PRIVATE }),
          ),
        ),
      ),
      [
        entry("p0"),
        entry("n1", { region: "now" }),
        entry("p1", { region: "now", origin: { ...WRITER, lastHumanEditAt: EDITED_MS } }),
      ],
    );

    expect(
      Array.map(views.blocks, ({ blockId, gate, kind, owner, lastHumanEditAt, sentences }) => ({
        blockId,
        gate,
        kind,
        owner,
        lastHumanEditAt,
        sentences,
      })),
    ).toEqual([
      {
        blockId: "p0",
        gate: null,
        kind: "paragraph",
        owner: "writer",
        lastHumanEditAt: Option.none(),
        sentences: [
          { text: "Body text.", cites: [] },
          { text: "Private body.", cites: [] },
        ],
      },
      {
        blockId: "p1",
        gate: null,
        kind: "paragraph",
        owner: "writer",
        lastHumanEditAt: Option.some(DateTime.unsafeMake(EDITED_MS)),
        sentences: [{ text: "The launch moved to Friday.", cites: ["a1"] }],
      },
      {
        blockId: "p1#g1",
        gate: PRIVATE,
        kind: "gatedSentence",
        owner: "writer",
        lastHumanEditAt: Option.some(DateTime.unsafeMake(EDITED_MS)),
        sentences: [{ text: "Beta ships first.", cites: ["a2"] }],
      },
    ]);
  });

  it("maps each distinct provenance source to one anchor key in document order", () => {
    const views = viewsOf(
      storyDocJson(
        "Launch",
        paragraph(
          "p1",
          cited("Friday it is. ", "post_2", { quote: "Let's ship Friday." }),
          cited("QA agreed.", "post_1"),
        ),
        paragraph("p2", cited("Friday again.", "post_2", { quote: "A different quote." })),
      ),
      [entry("p1"), entry("p2")],
    );

    expect(Array.map(views.blocks, ({ sentences }) => sentences)).toEqual([
      [
        { text: "Friday it is.", cites: ["a1"] },
        { text: "QA agreed.", cites: ["a2"] },
      ],
      [{ text: "Friday again.", cites: ["a1"] }],
    ]);
    expect(
      Array.map(views.anchors, ({ key, kind, provenance: source, gate, at, excerpt }) => ({
        key,
        kind,
        ref: source.ref,
        gate,
        at,
        excerpt,
      })),
    ).toEqual([
      {
        key: "a1",
        kind: "message",
        ref: "post_2",
        gate: null,
        at: STARTED,
        excerpt: "Let's ship Friday.",
      },
      { key: "a2", kind: "message", ref: "post_1", gate: null, at: STARTED, excerpt: "" },
    ]);
  });

  it("dates an anchor from the matching evidence entry", () => {
    const fresh: StoryEvidenceEntry = evidence("e4", {
      provenance: { kind: "post", ref: "post_1", quote: null },
      at: DateTime.unsafeMake("2026-10-23T10:00:00.000Z"),
      authorMemberId: "member_a",
      kind: "decision",
    });
    const views = toBlockViews({
      read: {
        doc: storyDocJson("Launch", paragraph("p1", cited("QA agreed.", "post_1"))),
        blocks: [entry("p1")],
        coreSeq: 1,
      },
      evidenceIndex: indexEvidence([fresh]),
      covered: (gate) => gate === null,
      audienceGate: null,
      undatedAt: STARTED,
    });

    expect(views.anchors).toEqual([{ ...fresh, key: "a1" }]);
  });

  it("drops anchors from material the pass doesn't cover", () => {
    const views = toBlockViews({
      read: {
        doc: storyDocJson(
          "Launch",
          paragraph(
            "p1",
            cited("Public. ", "post_1"),
            cited("Leaked.", "chat_9", { kind: "chat_message", gate: PRIVATE }),
          ),
        ),
        blocks: [entry("p1")],
        coreSeq: 1,
      },
      evidenceIndex: new Map(),
      covered: (gate) => gate === null,
      audienceGate: null,
      undatedAt: STARTED,
    });

    expect(Array.map(views.anchors, ({ provenance: source }) => source.ref)).toEqual(["post_1"]);
    expect(sentencesOf(views, "p1")).toEqual(
      Option.some([
        { text: "Public.", cites: ["a1"] },
        { text: "Leaked.", cites: [] },
      ]),
    );
  });

  it("never offers an ungated block's anchor once its cited source narrowed past the pass", () => {
    const views = toBlockViews({
      read: {
        doc: storyDocJson(
          "Launch",
          paragraph("p1", cited("Public. ", "post_1"), cited("Went private.", "post_2")),
        ),
        blocks: [entry("p1")],
        coreSeq: 1,
      },
      evidenceIndex: new Map(),
      covered: (gate) => gate === null,
      audienceGate: null,
      undatedAt: STARTED,
      sourceGates: new Map([["post:post_2", [{ gate: PRIVATE, target: PRIVATE }]]]),
    });

    expect(Array.map(views.anchors, ({ provenance: source }) => source.ref)).toEqual(["post_1"]);
    expect(sentencesOf(views, "p1")).toEqual(
      Option.some([
        { text: "Public.", cites: ["a1"] },
        { text: "Went private.", cites: [] },
      ]),
    );
  });

  it("gives an anchor its cited source's current gate over the gate stamped on the mark", () => {
    const views = viewsOf(storyDocJson("Launch", paragraph("p1", cited("Moved.", "post_1"))), [
      entry("p1"),
    ]);
    const moved = toBlockViews({
      read: {
        doc: storyDocJson("Launch", paragraph("p1", cited("Moved.", "post_1"))),
        blocks: [entry("p1")],
        coreSeq: 1,
      },
      evidenceIndex: new Map(),
      covered: (gate) => gate === null || gate === PRIVATE,
      audienceGate: null,
      undatedAt: STARTED,
      sourceGates: new Map([["post:post_1", [{ gate: PRIVATE, target: PRIVATE }]]]),
    });

    expect(Array.map(views.anchors, ({ gate }) => gate)).toEqual([null]);
    expect(Array.map(moved.anchors, ({ gate }) => gate)).toEqual([PRIVATE]);
  });

  it("reads a chart's title and sources as its one sentence", () => {
    const chart: StoryNodeJson = {
      type: STORY_NODE.chart,
      attrs: {
        blockId: "c1",
        chart: { kind: "bar", title: "Signups by week", series: [] },
        sources: [{ kind: "post", ref: "post_7", quote: null }],
      },
    };
    const views = viewsOf(storyDocJson("Launch", chart), [entry("c1")]);

    expect(sentencesOf(views, "c1")).toEqual(
      Option.some([{ text: "Signups by week", cites: ["a1"] }]),
    );
  });

  it("reads the title from the document", () => {
    expect(storyDocTitle(storyDocJson("Mobile launch"))).toEqual({
      emoji: null,
      title: "Mobile launch",
    });
  });

  it.effect("never shows gated material the projection hides", () =>
    Effect.gen(function* () {
      const memory = yield* makeStoryCollabClientMemory;

      yield* memory.seed({
        storyId: "story_1",
        doc: storyDocJson(
          "Launch",
          paragraph(
            "p1",
            cited("Public plan. ", "post_1"),
            text(
              "Secret plan.",
              gateMark(PRIVATE),
              provenance("chat_1", { kind: "chat_message", gate: PRIVATE }),
            ),
          ),
          privateSection(
            { blockId: "s1", gate: PRIVATE },
            paragraph(
              "s1p",
              cited("Private section.", "chat_2", { kind: "chat_message", gate: PRIVATE }),
            ),
          ),
        ),
      });

      const read = yield* Effect.provide(
        Effect.flatMap(StoryCollabClient, (client) =>
          client.read({ storyId: "story_1", request: { gates: [] } }),
        ),
        memory.layer,
      );
      const views = toBlockViews({
        read,
        evidenceIndex: new Map(),
        covered: () => true,
        audienceGate: null,
        undatedAt: STARTED,
      });
      const shown = JSON.stringify(views);

      expect(Array.map(views.blocks, ({ blockId }) => blockId)).toEqual(["p1"]);
      expect(sentencesOf(views, "p1")).toEqual(
        Option.some([{ text: "Public plan.", cites: ["a1"] }]),
      );
      expect(Array.map(views.anchors, ({ provenance: source }) => source.ref)).toEqual(["post_1"]);
      expect(shown).not.toContain("Secret");
      expect(shown).not.toContain("Private section");
      expect(shown).not.toContain("chat_");
    }),
  );
});
