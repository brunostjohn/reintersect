import type { LockedStoryStatus } from "#stories/write/phase";
import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";
import { decideStatus, StoryStatusDecision } from "#stories/write/phase";
import {
  EDITED_AT,
  evidence,
  evidenceMap,
  NOW,
  passContext,
  STARTED,
  sentence,
  setStatus,
  utc,
} from "#stories/write/testFixtures";
import { NO_WAITING_PEOPLE } from "#stories/write/waitingPeople";

const OLD_AT = utc("2026-08-04T16:00:00.000Z");

const row = (overrides: Partial<LockedStoryStatus> = {}): LockedStoryStatus => ({
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAt: DateTime.toDateUtc(STARTED),
  waitingOnMemberIds: [],
  waitingOnPersonIds: [],
  waitingOnProbablePersonIds: [],
  waitingOnLabel: null,
  activityAt: DateTime.toDateUtc(NOW),
  importedHistory: false,
  ...overrides,
});

const importedRow = (overrides: Partial<LockedStoryStatus> = {}) =>
  row({
    phaseChangedAt: DateTime.toDateUtc(OLD_AT),
    activityAt: DateTime.toDateUtc(OLD_AT),
    importedHistory: true,
    ...overrides,
  });

const OLD_HISTORY = passContext({
  sourcePhases: ["doing"],
  evidence: evidenceMap([
    evidence("e1", { at: utc("2026-08-02T10:00:00.000Z") }),
    evidence("e2", { kind: "statusChange", phase: "doing", at: OLD_AT }),
    evidence("e5", { kind: "statusChange", phase: "done", at: OLD_AT }),
  ]),
});

const fromOldHistory = (op: ReturnType<typeof setStatus>, current: LockedStoryStatus) =>
  decideStatus({ ctx: OLD_HISTORY, index: 0, op, row: current, outside: NO_WAITING_PEOPLE });

const personRow = row({
  phase: "waiting",
  phaseSource: "person",
  phaseChangedAt: DateTime.toDateUtc(EDITED_AT),
  waitingOnLabel: "the vendor",
});

const OUTSIDE = {
  personIds: ["person_dana", "person_eve"],
  probablePersonIds: ["person_eve"],
};

const WAITING_CTX = passContext({ sourcePhases: ["discussing", "waiting"] });

const waitOn = (...waitingOn: ReadonlyArray<string>) =>
  setStatus({
    phase: "waiting",
    waitingOn,
    whereStands: sentence("The team waits on the vendor.", "e1"),
  });

const decide = (
  op: ReturnType<typeof setStatus>,
  current: LockedStoryStatus,
  outside = NO_WAITING_PEOPLE,
) => decideStatus({ ctx: passContext(), index: 0, op, row: current, outside });

const decideWaiting = (op: ReturnType<typeof setStatus>, current: LockedStoryStatus) =>
  decideStatus({ ctx: WAITING_CTX, index: 0, op, row: current, outside: OUTSIDE });

describe("decideStatus", () => {
  it("moves a machine phase to the phase the cited evidence shows", () => {
    expect(decide(setStatus(), row())).toStrictEqual(
      StoryStatusDecision.Apply({
        row: row(),
        next: {
          phase: "doing",
          phaseSource: "machine",
          phaseChangedAt: DateTime.toDateUtc(NOW),
          waitingOnMemberIds: [],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
          waitingOnLabel: null,
        },
        whereStands: {
          text: "The team is building the Friday release.",
          sources: [{ kind: "conversation", id: "post_e2" }],
        },
        history: false,
      }),
    );
  });

  it("clears where it stands when the writer has nothing to add, and still moves the phase", () => {
    expect(decide(setStatus({ whereStands: null }), row())).toStrictEqual(
      StoryStatusDecision.Apply({
        row: row(),
        next: {
          phase: "doing",
          phaseSource: "machine",
          phaseChangedAt: DateTime.toDateUtc(NOW),
          waitingOnMemberIds: [],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
          waitingOnLabel: null,
        },
        whereStands: { text: null, sources: [] },
        history: false,
      }),
    );
  });

  it("backs a phase with its evidence keys when where it stands is empty", () => {
    const decision = decideStatus({
      ctx: passContext({ sourcePhases: ["discussing"] }),
      index: 0,
      op: setStatus({ phase: "done", evidence: ["e3"], whereStands: null }),
      row: row(),
      outside: NO_WAITING_PEOPLE,
    });

    expect(decision._tag).toBe("Apply");
  });

  it("lets a cited Decision move a story to doing when no source shows doing", () => {
    const ctx = passContext({ sourcePhases: ["discussing"] });
    const decision = decideStatus({
      ctx,
      index: 0,
      op: setStatus({
        phase: "doing",
        evidence: ["e3"],
        whereStands: sentence("Seats pricing ships in Q4.", "e3"),
      }),
      row: row(),
      outside: NO_WAITING_PEOPLE,
    });

    expect(decision._tag).toBe("Apply");
  });

  it("keeps a person's phase against evidence from before their change", () => {
    const op = setStatus({
      overridesHuman: true,
      contradictingEvidence: ["e1"],
      whereStands: sentence("The team is building the Friday release.", "e1"),
    });

    expect(decide(op, personRow)).toStrictEqual(
      StoryStatusDecision.Hold({ reason: "personHolds" }),
    );
  });

  it("lets newer evidence replace a person's phase and clears their waiting label", () => {
    const op = setStatus({ overridesHuman: true, contradictingEvidence: ["e2"] });
    const decision = decide(op, personRow);

    expect(decision).toMatchObject({
      _tag: "Apply",
      next: {
        phase: "doing",
        phaseSource: "machine",
        phaseChangedAt: DateTime.toDateUtc(NOW),
        waitingOnLabel: null,
      },
    });
  });

  it("holds a person's phase when the writer doesn't claim to override it", () => {
    expect(decide(setStatus(), personRow)).toStrictEqual(
      StoryStatusDecision.Hold({ reason: "personHolds" }),
    );
  });

  it("rejects a phase no covered source and no cited status change supports", () => {
    const op = setStatus({
      phase: "waiting",
      waitingOn: ["member_b"],
      whereStands: sentence("The team waits on the vendor.", "e1"),
    });

    expect(decide(op, row())).toStrictEqual(StoryStatusDecision.Hold({ reason: "unsupported" }));
  });

  it("keeps the change time and label when only the where-it-stands line moves", () => {
    const current = row({ phase: "doing", waitingOnLabel: "the vendor" });

    expect(decide(setStatus(), current)).toMatchObject({
      _tag: "Apply",
      next: {
        phase: "doing",
        phaseChangedAt: DateTime.toDateUtc(STARTED),
        waitingOnLabel: "the vendor",
      },
    });
  });

  it("waits on the covered cards' outside people beside the members, guesses marked", () => {
    expect(decideWaiting(waitOn("member_b"), row())).toMatchObject({
      _tag: "Apply",
      next: {
        phase: "waiting",
        phaseChangedAt: DateTime.toDateUtc(NOW),
        waitingOnMemberIds: ["member_b"],
        waitingOnPersonIds: ["person_dana", "person_eve"],
        waitingOnProbablePersonIds: ["person_eve"],
        waitingOnLabel: null,
      },
    });
  });

  it("drops the outside people once the story stops waiting", () => {
    const current = row({
      phase: "waiting",
      waitingOnPersonIds: ["person_dana"],
      waitingOnProbablePersonIds: ["person_dana"],
      waitingOnLabel: "the vendor",
    });

    expect(decide(setStatus(), current, OUTSIDE)).toMatchObject({
      _tag: "Apply",
      next: {
        phase: "doing",
        waitingOnMemberIds: [],
        waitingOnPersonIds: [],
        waitingOnProbablePersonIds: [],
        waitingOnLabel: null,
      },
    });
  });

  it("keeps the label when the same people still wait and only a guess was confirmed", () => {
    const current = row({
      phase: "waiting",
      waitingOnPersonIds: ["person_dana", "person_eve"],
      waitingOnProbablePersonIds: ["person_dana", "person_eve"],
      waitingOnLabel: "the vendor",
    });

    expect(decideWaiting(waitOn(), current)).toMatchObject({
      _tag: "Apply",
      next: {
        phaseChangedAt: DateTime.toDateUtc(STARTED),
        waitingOnPersonIds: ["person_dana", "person_eve"],
        waitingOnProbablePersonIds: ["person_eve"],
        waitingOnLabel: "the vendor",
      },
    });
  });

  it("clears the label when a new outside person joins the wait", () => {
    const current = row({
      phase: "waiting",
      waitingOnPersonIds: ["person_dana"],
      waitingOnLabel: "the vendor",
    });

    expect(decideWaiting(waitOn(), current)).toMatchObject({
      _tag: "Apply",
      next: { waitingOnPersonIds: ["person_dana", "person_eve"], waitingOnLabel: null },
    });
  });

  it("dates a live move from old evidence at the pass, as before", () => {
    expect(fromOldHistory(setStatus(), row())).toMatchObject({
      _tag: "Apply",
      next: { phase: "doing", phaseChangedAt: DateTime.toDateUtc(NOW) },
      history: false,
    });
  });

  it("lands an open story from old imported history in Quiet, dated 14 days after its activity", () => {
    expect(fromOldHistory(setStatus(), importedRow())).toMatchObject({
      _tag: "Apply",
      next: {
        phase: "quiet",
        phaseSource: "machine",
        phaseChangedAt: DateTime.toDateUtc(utc("2026-08-18T16:00:00.000Z")),
        waitingOnMemberIds: [],
      },
      history: true,
    });
  });

  it("keeps a quiet story from imported history quiet when the writer picks an open phase", () => {
    expect(
      fromOldHistory(
        setStatus(),
        importedRow({ phase: "quiet", phaseChangedAt: DateTime.toDateUtc(NOW) }),
      ),
    ).toMatchObject({
      _tag: "Apply",
      next: { phase: "quiet", phaseChangedAt: DateTime.toDateUtc(NOW) },
      history: true,
    });
  });

  it("takes Done from imported history at the cited time", () => {
    expect(
      fromOldHistory(
        setStatus({ phase: "done", evidence: ["e5"], whereStands: null }),
        importedRow(),
      ),
    ).toMatchObject({
      _tag: "Apply",
      next: { phase: "done", phaseChangedAt: DateTime.toDateUtc(OLD_AT) },
      history: true,
    });
  });

  it("never dates an imported move before the story's last phase change", () => {
    expect(
      fromOldHistory(
        setStatus(),
        importedRow({
          phaseChangedAt: DateTime.toDateUtc(EDITED_AT),
          activityAt: DateTime.toDateUtc(NOW),
        }),
      ),
    ).toMatchObject({
      _tag: "Apply",
      next: { phase: "doing", phaseChangedAt: DateTime.toDateUtc(EDITED_AT) },
      history: true,
    });
  });
});
