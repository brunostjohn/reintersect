import { describe, expect, it } from "@effect/vitest";
import { ConversationType } from "@reintersect/database";
import { Option } from "effect";
import { CircleAgentChoice } from "#circleAgent/outcomeTools";
import { planDmTurn, storedDmPlan } from "./plan.ts";

const REQUEST = "@Reintersect go through the launch notes and write them up";

const plan = (choice: Option.Option<CircleAgentChoice>, changed = false) =>
  planDmTurn({ choice, changed, request: REQUEST });

describe("planDmTurn", () => {
  it("answers with the reply the model chose", () => {
    expect(
      plan(Option.some(CircleAgentChoice.Reply({ message: "It is on Thursday." }))),
    ).toStrictEqual(Option.some({ kind: "answer", message: "It is on Thursday." }));
  });

  it("starts a Reintersect run when the model asks for one", () => {
    expect(
      plan(
        Option.some(
          CircleAgentChoice.StartRun({
            acknowledgement: "Writing up the launch notes.",
            brief: "Write up the launch notes.",
            agent: ConversationType.reintersect,
          }),
        ),
      ),
    ).toStrictEqual(
      Option.some({
        kind: "run",
        acknowledgement: "Writing up the launch notes.",
        brief: "Write up the launch notes.",
        agent: ConversationType.reintersect,
        handoff: false,
      }),
    );
  });

  it("says what it can do instead when asked for an agent it cannot hand a run to", () => {
    const refused = plan(
      Option.some(
        CircleAgentChoice.StartRun({
          acknowledgement: "Handing this to Codex.",
          brief: "Fix the flaky test.",
          agent: ConversationType.codex,
        }),
      ),
    );

    expect(refused).toStrictEqual(
      Option.some({
        kind: "notice",
        text: "I can't hand this to Codex from a direct message. I can run it myself instead: mention me again and ask.",
      }),
    );
  });

  it("plans the call the model staged, with the reply as its answer and nobody invited", () => {
    const call = {
      callId: "call_1",
      title: null,
      scheduledFor: Date.parse("2026-10-16T09:00:00.000Z"),
      durationMinutes: 30,
      timeZone: "Europe/Dublin",
    };

    expect(
      plan(
        Option.some(
          CircleAgentChoice.ScheduleCall({
            message: "Scheduled for Friday at 10:00.",
            call: { ...call, invitees: [], inviteEmails: [] },
          }),
        ),
      ),
    ).toStrictEqual(Option.some({ kind: "call", message: "Scheduled for Friday at 10:00.", call }));
  });

  it("reacts with the emoji the model chose", () => {
    expect(plan(Option.some(CircleAgentChoice.React({ key: "👍" })))).toStrictEqual(
      Option.some({ kind: "react", key: "👍" }),
    );
  });

  it("hands the request to a run when the model finished without choosing and nothing changed", () => {
    expect(plan(Option.none())).toStrictEqual(
      Option.some({
        kind: "run",
        acknowledgement: "",
        brief: REQUEST,
        agent: ConversationType.reintersect,
        handoff: true,
      }),
    );
  });

  it("plans nothing when the model finished without choosing after a change", () => {
    expect(plan(Option.none(), true)).toStrictEqual(Option.none());
  });

  it("treats an outcome a direct message does not have as no choice", () => {
    expect(plan(Option.some(CircleAgentChoice.StayQuiet()), true)).toStrictEqual(Option.none());
    expect(plan(Option.some(CircleAgentChoice.StartDecision()), true)).toStrictEqual(Option.none());
  });
});

describe("storedDmPlan", () => {
  it("reads back a stored plan and ignores a missing or unreadable one", () => {
    expect(storedDmPlan({ kind: "answer", message: "It is on Thursday." })).toStrictEqual(
      Option.some({ kind: "answer", message: "It is on Thursday." }),
    );
    expect(
      storedDmPlan({
        kind: "call",
        message: "Scheduled for Friday at 10:00.",
        call: {
          callId: "call_1",
          title: "Launch check-in",
          scheduledFor: 1_792_141_200_000,
          durationMinutes: 45,
          timeZone: "Europe/Dublin",
        },
      }),
    ).toStrictEqual(
      Option.some({
        kind: "call",
        message: "Scheduled for Friday at 10:00.",
        call: {
          callId: "call_1",
          title: "Launch check-in",
          scheduledFor: 1_792_141_200_000,
          durationMinutes: 45,
          timeZone: "Europe/Dublin",
        },
      }),
    );
    expect(storedDmPlan({ kind: "react", key: "custom:emoji_1" })).toStrictEqual(
      Option.some({ kind: "react", key: "custom:emoji_1" }),
    );
    expect(storedDmPlan(null)).toStrictEqual(Option.none());
    expect(storedDmPlan({ kind: "decision" })).toStrictEqual(Option.none());
  });
});
