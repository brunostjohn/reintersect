import type { MemoryScope, PersonMemoryFacts } from "@reintersect/agent-memory";
import type { MemoryBlockExtras } from "#ai/memoryBlockExtras";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { NO_MEMORY_BLOCK_EXTRAS } from "#ai/memoryBlockExtras";
import { memoryExtrasSections } from "./memoryBlockExtrasRender";
import { memoryMetadataBlock } from "./memoryBlockRender";

const ORGANIZATION_ID = "org-1";

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "team-1",
};

const CIRCLE_LABELS: ReadonlyMap<string, string> = new Map([["team-1", "Platform & Infra"]]);

const NO_CIRCLE_LABELS: ReadonlyMap<string, string> = new Map();

const CONTRADICTION = {
  conversationId: "conversation-1",
  id: "contradiction-1",
  latest: {
    createdAt: new Date("2026-09-12T10:00:00Z"),
    id: "memory-new",
    text: "Bruno leads the design system work.",
  },
  previous: {
    createdAt: new Date("2026-09-01T10:00:00Z"),
    id: "memory-old",
    text: "Bruno leads the mobile app work.",
  },
};

const LAST_TIME = {
  createdAt: new Date("2026-09-14T10:00:00Z"),
  entities: ["zero"],
  id: "memory-work",
  text: "Bruno is migrating the queue to Zero.",
};

const PEOPLE: ReadonlyArray<PersonMemoryFacts> = [
  {
    memberId: "member-2",
    name: "Ada Lovelace",
    facts: [
      {
        createdAt: new Date("2026-09-03T10:00:00Z"),
        id: "memory-ada-1",
        kind: "profile",
        scope: CIRCLE_SCOPE,
        text: "Ada owns the ingestion pipeline.",
      },
      {
        createdAt: new Date("2026-09-04T10:00:00Z"),
        id: "memory-ada-2",
        kind: "commitment",
        scope: CIRCLE_SCOPE,
        text: "Ada ships the backfill by Friday.",
      },
    ],
  },
];

const sections = (extras: MemoryBlockExtras, circleLabels = CIRCLE_LABELS) =>
  memoryExtrasSections({ circleLabels, extras, sensitiveValues: [] });

describe("memoryExtrasSections", () => {
  it("renders the contradiction with both dates and both ids", () => {
    expect(
      sections({ ...NO_MEMORY_BLOCK_EXTRAS, contradiction: Option.some(CONTRADICTION) }),
    ).toStrictEqual([
      'contradiction:\n- Earlier you said "Bruno leads the mobile app work." (1 September 2026), now "Bruno leads the design system work."; going with the newer one (ids memory-old, memory-new)',
    ]);
  });

  it("renders the last time line as a dated work state", () => {
    expect(sections({ ...NO_MEMORY_BLOCK_EXTRAS, lastTime: Option.some(LAST_TIME) })).toStrictEqual(
      [
        "last time:\n- Bruno is migrating the queue to Zero. (work state, 14 September 2026, id memory-work)",
      ],
    );
  });

  it("nests each person's facts under their name", () => {
    expect(sections({ ...NO_MEMORY_BLOCK_EXTRAS, people: PEOPLE })).toStrictEqual([
      "people here:\n- Ada Lovelace\n  - Ada owns the ingestion pipeline. (profile, Circle: Platform &amp; Infra, 3 September 2026, id memory-ada-1)\n  - Ada ships the backfill by Friday. (commitment, Circle: Platform &amp; Infra, 4 September 2026, id memory-ada-2)",
    ]);
  });

  it("omits every section that holds nothing", () => {
    expect(sections(NO_MEMORY_BLOCK_EXTRAS)).toStrictEqual([]);
  });

  it("redacts a secret that reached a fact", () => {
    const rendered = memoryExtrasSections({
      circleLabels: NO_CIRCLE_LABELS,
      extras: { ...NO_MEMORY_BLOCK_EXTRAS, lastTime: Option.some(LAST_TIME) },
      sensitiveValues: ["Zero"],
    });

    expect(rendered[0]).not.toContain("to Zero.");
  });
});

describe("memoryMetadataBlock with extras", () => {
  const fact = {
    id: "memory-1",
    text: "Bruno reviews pull requests on Fridays.",
    kind: "preference" as const,
    salience: "useful" as const,
    entities: [],
    scope: { kind: "workspace", organizationId: ORGANIZATION_ID } satisfies MemoryScope,
    aboutMemberId: null,
    createdAt: new Date("2026-09-01T10:00:00Z"),
    validUntil: null,
    dueAt: null,
    tag: null,
    score: 1,
    hop: 0 as const,
    sources: [],
  };

  it("stays byte identical to the block without extras", () => {
    const plain = memoryMetadataBlock({
      circleLabels: NO_CIRCLE_LABELS,
      facts: [fact],
      sensitiveValues: [],
    });
    const empty = memoryMetadataBlock({
      circleLabels: NO_CIRCLE_LABELS,
      extras: sections(NO_MEMORY_BLOCK_EXTRAS),
      facts: [fact],
      sensitiveValues: [],
    });

    expect(Option.getOrNull(empty)).toBe(Option.getOrNull(plain));
  });

  it("puts the extras after the relations key", () => {
    const block = memoryMetadataBlock({
      circleLabels: CIRCLE_LABELS,
      extras: sections({ ...NO_MEMORY_BLOCK_EXTRAS, people: PEOPLE }),
      facts: [fact],
      relations: [
        {
          subject: "Bruno St John",
          relation: "reviews",
          object: "pull requests",
          memoryId: "memory-1",
          scope: CIRCLE_SCOPE,
        },
      ],
      sensitiveValues: [],
    });
    const text = Option.getOrNull(block) ?? "";

    expect(text.indexOf("relations:")).toBeLessThan(text.indexOf("people here:"));
    expect(text).toContain("\n- Ada Lovelace\n");
  });
});
