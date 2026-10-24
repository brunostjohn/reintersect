import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { PromiseSettled } from "#evals/structuring/promise/artifact";
import type { LoggedPromiseRow, StoredPromiseRow } from "#evals/structuring/promise/replaySchema";
import { describe, expect, it } from "@effect/vitest";
import { EMPTY_SETTLED } from "#evals/structuring/promise/artifact";
import {
  fateOf,
  fateTable,
  labelledPromisesOf,
  unlabelledOf,
} from "#evals/structuring/promise/replayScore";

const SAID_AT = "2026-10-13T10:00:00.000Z";

const LATER_AT = "2026-10-13T11:00:00.000Z";

const message = (id: string, createdAt: string): ChatMessage => ({
  id,
  authorId: "kai",
  authorKind: "member",
  createdAt,
  text: "I'll send the deck",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const FIRST_ROW: LoggedPromiseRow = {
  id: "row1",
  task: "promise",
  source: "dm",
  createdAt: SAID_AT,
  promptVersion: "2026-10-12.2",
  privacy: true,
  messageIds: ["m1"],
  aliases: {},
  input: {
    source: "dm",
    at: SAID_AT,
    people: { kai: "Kai", ada: "Ada" },
    timeZones: {},
    targets: [{ message: message("m1", SAID_AT), context: [], canChange: [], canRelease: [] }],
    openPromises: [],
  },
  output: null,
  outcome: "applied",
};

const SECOND_ROW: LoggedPromiseRow = {
  ...FIRST_ROW,
  id: "row2",
  createdAt: LATER_AT,
  messageIds: ["m2"],
  aliases: { P1: "p1" },
  input: {
    ...FIRST_ROW.input,
    at: LATER_AT,
    targets: [{ message: message("m2", LATER_AT), context: [], canChange: ["P1"], canRelease: [] }],
    openPromises: [
      {
        alias: "P1",
        ownerId: "kai",
        counterpartIds: ["ada"],
        text: "Send Ada the deck",
        dueAt: null,
        saidAt: SAID_AT,
      },
    ],
  },
};

const STORED: StoredPromiseRow = {
  id: "p1",
  source: "dm",
  createdAt: SAID_AT,
  text: "Send Ada the deck",
  status: "open",
  closedKind: null,
  dueAt: null,
  confidence: 0.9,
  dmMessageId: "m2",
  chatMessageId: null,
  callId: null,
  sourceKey: "dm:m2:0",
  ownerMemberId: "kai",
};

const LABELLED = labelledPromisesOf({
  pairs: [{ row: STORED, label: { id: "p1", verdict: "keep", class: "", note: "" } }],
  rows: [FIRST_ROW, SECOND_ROW],
});

const promiseOn = (messageId: string, text: string): PromiseSettled["promises"][number] => ({
  messageId,
  ownerId: "kai",
  counterpartIds: ["ada"],
  text,
  dueAt: null,
  confidence: 0.9,
  ordinal: 0,
});

const settled = (first: Partial<PromiseSettled>, second: Partial<PromiseSettled>) => [
  { row: FIRST_ROW, settled: { ...EMPTY_SETTLED, ...first } },
  { row: SECOND_ROW, settled: { ...EMPTY_SETTLED, ...second } },
];

describe("promise replay scoring", () => {
  it("finds the line a promise stands on and the earlier line a later call was offered it from", () => {
    expect(LABELLED).toMatchObject([{ line: "m2", earlierLines: ["m1"], readable: true }]);
  });

  it("keeps, rewrites or drops a labelled promise by what stands on its line", () => {
    const kept = fateOf(settled({}, { promises: [promiseOn("m2", "send ada the deck ")] }));
    const rewritten = fateOf(settled({}, { promises: [promiseOn("m2", "Send Ada the Q3 deck")] }));
    const earlier = fateOf(settled({ promises: [promiseOn("m1", "Send Ada the deck")] }, {}));
    const dropped = fateOf(settled({}, {}));

    expect(LABELLED.map(kept)).toEqual([
      { fate: "kept", text: "send ada the deck ", closedLater: false },
    ]);
    expect(LABELLED.map(rewritten)[0]?.fate).toBe("rewritten");
    expect(LABELLED.map(earlier)[0]?.fate).toBe("earlierLine");
    expect(LABELLED.map(dropped)[0]?.fate).toBe("dropped");
  });

  it("marks a promise closed when a later call takes back the alias it was offered under", () => {
    const closing = settled(
      { promises: [promiseOn("m1", "Send Ada the deck")] },
      { withdrawals: [{ alias: "P1", messageId: "m2", authorId: "kai", confidence: 0.9 }] },
    );
    const judged = LABELLED.map((labelled) => ({ labelled, fate: fateOf(closing)(labelled) }));

    expect(judged[0]?.fate).toMatchObject({ fate: "earlierLine", closedLater: true });
    expect(fateTable(judged).byVerdict.keep).toMatchObject({
      labelled: 1,
      earlierLine: 1,
      closedLater: 1,
    });
  });

  it("lists new promises on lines no labelled promise covers", () => {
    expect(
      unlabelledOf(
        LABELLED,
        settled(
          { promises: [promiseOn("m1", "Send Ada the deck")] },
          {
            promises: [promiseOn("m3", "Book the room")],
          },
        ),
      ),
    ).toEqual([
      { rowId: "row2", source: "dm", messageId: "m3", text: "Book the room", confidence: 0.9 },
    ]);
  });
});
