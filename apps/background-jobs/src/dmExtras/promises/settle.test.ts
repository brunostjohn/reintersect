import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { settlePromises } from "./settle.ts";
import {
  ANA,
  answer,
  CHANGE,
  CIRCLE_PEOPLE,
  entry,
  KAI,
  LEE,
  line,
  PROMISE,
  promptInput,
  RELEASE,
  redated,
  STORED,
  target,
  withdrawal,
} from "./testFixtures.ts";

const FRIDAY = Option.some(new Date("2026-10-16T16:00:00.000Z"));

const MONDAY = Option.some(new Date("2026-10-19T16:00:00.000Z"));

const LATER = line({ id: "m5", authorId: KAI, text: "forget it, I can't", minute: 5 });

const IN_BATCH = promptInput({ targets: [target(PROMISE), target(CHANGE)] });

const WITH_STORED = promptInput({
  targets: [target(CHANGE, { canChange: ["P1"] }), target(LATER, { canChange: ["P1"] })],
  openPromises: [STORED],
});

const BYSTANDER = line({ id: "m6", authorId: LEE, text: "no need, forget it", minute: 6 });

const IN_CIRCLE = promptInput({
  source: "circleChat",
  people: CIRCLE_PEOPLE,
  targets: [target(PROMISE), target(RELEASE), target(BYSTANDER)],
});

const NOTHING = { promises: [], revisions: [], withdrawals: [], releases: [], ignored: [] };

const settle = (input: typeof IN_BATCH, given: ReturnType<typeof answer>) =>
  settlePromises({ input, answer: given, minConfidence: 0.7 });

const standing = (input: typeof IN_BATCH, given: ReturnType<typeof answer>) =>
  settle(input, given).promises.map(({ messageId, dueAt, ordinal }) => ({
    messageId,
    dueAt,
    ordinal,
  }));

describe("settlePromises within one batch", () => {
  it("keeps a promise nothing changes", () => {
    expect(settle(IN_BATCH, answer([entry()]))).toStrictEqual({
      promises: [
        {
          messageId: PROMISE.id,
          ownerId: KAI,
          counterpartIds: [ANA],
          text: "Send the contract to Ana",
          dueAt: FRIDAY,
          confidence: 0.9,
          ordinal: 0,
        },
      ],
      revisions: [],
      withdrawals: [],
      releases: [],
      ignored: [],
    });
  });

  it("leaves one promise with the new date when a later line re-dates it", () => {
    expect(standing(IN_BATCH, answer([entry(), redated()]))).toStrictEqual([
      { messageId: CHANGE.id, dueAt: MONDAY, ordinal: 0 },
    ]);
  });

  it("leaves nothing when a later line takes the promise back", () => {
    expect(settle(IN_BATCH, answer([entry()], [withdrawal()]))).toStrictEqual(NOTHING);
  });

  it("keeps the earlier promise when the re-date is under the cut-off", () => {
    const settled = settle(IN_BATCH, answer([entry(), redated({ confidence: 0.5 })]));

    expect(standing(IN_BATCH, answer([entry(), redated({ confidence: 0.5 })]))).toStrictEqual([
      { messageId: PROMISE.id, dueAt: FRIDAY, ordinal: 0 },
    ]);
    expect(settled.ignored).toStrictEqual([
      { kind: "replace", messageId: CHANGE.id, promise: "N1", confidence: 0.5 },
    ]);
  });

  it("keeps the earlier promise when the withdrawal is under the cut-off", () => {
    const settled = settle(IN_BATCH, answer([entry()], [withdrawal({ confidence: 0.4 })]));

    expect(settled.promises).toHaveLength(1);
    expect(settled.ignored).toStrictEqual([
      { kind: "withdraw", messageId: CHANGE.id, promise: "N1", confidence: 0.4 },
    ]);
  });

  it("lets a re-date stand on its own when the earlier promise was under the cut-off", () => {
    expect(standing(IN_BATCH, answer([entry({ confidence: 0.5 }), redated()]))).toStrictEqual([
      { messageId: CHANGE.id, dueAt: MONDAY, ordinal: 0 },
    ]);
  });

  it("carries over who it was promised to when the re-date names nobody", () => {
    expect(
      settle(IN_BATCH, answer([entry(), redated({ counterpartIds: [] })])).promises[0]
        ?.counterpartIds,
    ).toStrictEqual([ANA]);
  });

  it("keeps a second promise on the same line where it was when the first is re-dated", () => {
    expect(
      standing(
        IN_BATCH,
        answer([
          entry(),
          entry({ key: "N2", text: "Book the room" }),
          redated({ key: "N3", replaces: "N1" }),
        ]),
      ),
    ).toStrictEqual([
      { messageId: PROMISE.id, dueAt: FRIDAY, ordinal: 1 },
      { messageId: CHANGE.id, dueAt: MONDAY, ordinal: 0 },
    ]);
  });

  it("leaves nothing when the only person it was made to releases it", () => {
    const input = promptInput({ targets: [target(PROMISE), target(RELEASE)] });

    expect(settle(input, answer([entry()], [withdrawal({ messageId: RELEASE.id })]))).toStrictEqual(
      NOTHING,
    );
  });

  it("keeps a promise made to several people when one of them releases it", () => {
    expect(
      settle(
        IN_CIRCLE,
        answer([entry({ counterpartIds: [ANA, LEE] })], [withdrawal({ messageId: RELEASE.id })]),
      ).promises,
    ).toHaveLength(1);
  });

  it("keeps the promise when someone it was not made to says to forget it", () => {
    expect(
      settle(IN_CIRCLE, answer([entry()], [withdrawal({ messageId: BYSTANDER.id })])).promises,
    ).toHaveLength(1);
  });
});

describe("settlePromises against stored promises", () => {
  it("reports a re-date of a stored promise as a revision on the changing line", () => {
    expect(settle(WITH_STORED, answer([redated({ key: "N1", replaces: "P1" })]))).toStrictEqual({
      promises: [],
      revisions: [
        {
          alias: "P1",
          messageId: CHANGE.id,
          authorId: KAI,
          text: "Send the contract to Ana",
          dueAt: MONDAY,
          confidence: 0.9,
          ordinal: 0,
        },
      ],
      withdrawals: [],
      releases: [],
      ignored: [],
    });
  });

  it("reports a stored promise taken back", () => {
    expect(settle(WITH_STORED, answer([], [withdrawal({ promise: "P1" })]))).toStrictEqual({
      promises: [],
      revisions: [],
      withdrawals: [{ alias: "P1", messageId: CHANGE.id, authorId: KAI, confidence: 0.9 }],
      releases: [],
      ignored: [],
    });
  });

  it("changes nothing when the change is under the cut-off", () => {
    expect(
      settle(
        WITH_STORED,
        answer(
          [redated({ key: "N1", replaces: "P1", confidence: 0.6 })],
          [withdrawal({ messageId: LATER.id, promise: "P1", confidence: 0.3 })],
        ),
      ),
    ).toStrictEqual({
      ...NOTHING,
      ignored: [
        { kind: "replace", messageId: CHANGE.id, promise: "P1", confidence: 0.6 },
        { kind: "withdraw", messageId: LATER.id, promise: "P1", confidence: 0.3 },
      ],
    });
  });

  it("lets the last line win when a stored promise is re-dated and then taken back", () => {
    const settled = settle(
      WITH_STORED,
      answer(
        [redated({ key: "N1", replaces: "P1" })],
        [withdrawal({ messageId: LATER.id, promise: "P1" })],
      ),
    );

    expect(settled.revisions).toStrictEqual([]);
    expect(settled.withdrawals).toStrictEqual([
      { alias: "P1", messageId: LATER.id, authorId: KAI, confidence: 0.9 },
    ]);
  });

  it("reports a stored promise released by the person it was made to", () => {
    const input = promptInput({
      targets: [target(RELEASE, { canRelease: ["P1"] })],
      openPromises: [STORED],
    });

    expect(
      settle(input, answer([], [withdrawal({ messageId: RELEASE.id, promise: "P1" })])),
    ).toStrictEqual({
      ...NOTHING,
      releases: [{ alias: "P1", messageId: RELEASE.id, authorId: ANA, confidence: 0.9 }],
    });
  });

  it("lets the owner's own change in the same window decide over a release", () => {
    const input = promptInput({
      targets: [target(RELEASE, { canRelease: ["P1"] }), target(LATER, { canChange: ["P1"] })],
      openPromises: [STORED],
    });
    const settled = settle(
      input,
      answer(
        [redated({ key: "N1", messageId: LATER.id, replaces: "P1" })],
        [withdrawal({ messageId: RELEASE.id, promise: "P1" })],
      ),
    );

    expect(settled.releases).toStrictEqual([]);
    expect(settled.revisions).toHaveLength(1);
  });

  it("treats a promise that names an alias the line was not given as a new promise", () => {
    const input = promptInput({ targets: [target(CHANGE)], openPromises: [STORED] });
    const settled = settle(input, answer([redated({ key: "N1", replaces: "P1" })]));

    expect(settled.revisions).toStrictEqual([]);
    expect(settled.promises).toHaveLength(1);
  });
});
