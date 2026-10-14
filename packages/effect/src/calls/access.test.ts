import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { canEndCall, joinWindowOpen, validateGuestName } from "#calls/access";
import { callRoomName } from "#calls/constants";
import { guestState } from "#calls/guest";
import { CallGuestNameInvalidError } from "#errors/index";

const MINUTE_MS = 60_000;
const SCHEDULED_FOR = new Date("2026-09-23T15:00:00.000Z");
const T = SCHEDULED_FOR.getTime();

const scheduled = { status: "scheduled", scheduledFor: SCHEDULED_FOR, startedAt: null } as const;
const instant = { status: "scheduled", scheduledFor: null, startedAt: null } as const;

describe("joinWindowOpen", () => {
  it("opens scheduled calls fifteen minutes before their start", () => {
    expect(joinWindowOpen({ call: scheduled, nowMs: T - 16 * MINUTE_MS })).toBe(false);
    expect(joinWindowOpen({ call: scheduled, nowMs: T - 15 * MINUTE_MS })).toBe(true);
    expect(joinWindowOpen({ call: scheduled, nowMs: T - 14 * MINUTE_MS })).toBe(true);
  });

  it("keeps instant calls open", () => {
    expect(joinWindowOpen({ call: instant, nowMs: 0 })).toBe(true);
  });
});

describe("canEndCall", () => {
  const call = {
    createdById: "mem_creator",
    teamId: "team_1",
    dmMemberAId: null,
    dmMemberBId: null,
  };
  const dmCall = {
    createdById: "mem_a",
    teamId: null,
    dmMemberAId: "mem_a",
    dmMemberBId: "mem_b",
  };

  it("allows the creator and circle owners or admins", () => {
    expect(canEndCall({ call, memberId: "mem_creator", teamRole: "member" })).toBe(true);
    expect(canEndCall({ call, memberId: "mem_other", teamRole: "admin" })).toBe(true);
    expect(canEndCall({ call, memberId: "mem_other", teamRole: "owner" })).toBe(true);
    expect(canEndCall({ call, memberId: "mem_other", teamRole: "member" })).toBe(false);
  });

  it("allows either person in a DM call and nobody else", () => {
    expect(canEndCall({ call: dmCall, memberId: "mem_a", teamRole: null })).toBe(true);
    expect(canEndCall({ call: dmCall, memberId: "mem_b", teamRole: null })).toBe(true);
    expect(canEndCall({ call: dmCall, memberId: "mem_c", teamRole: "owner" })).toBe(false);
  });
});

describe("validateGuestName", () => {
  it.effect("trims and collapses whitespace", () =>
    Effect.gen(function* () {
      expect(yield* validateGuestName("  Ada \t  Lovelace \n")).toBe("Ada Lovelace");
      expect(yield* validateGuestName("Zoë 🦊")).toBe("Zoë 🦊");
    }),
  );

  it.effect("rejects empty, long, unprintable and link-like names", () =>
    Effect.gen(function* () {
      const cases = [
        ["   ", "empty"],
        ["a".repeat(61), "tooLong"],
        ["Ada\u0007", "notPrintable"],
        ["Ada‮evil", "notPrintable"],
        ["https://spam.example", "url"],
        ["visit www.spam", "url"],
        ["spam.com", "url"],
      ] as const;

      for (const [name, reason] of cases) {
        const exit = yield* Effect.exit(validateGuestName(name));

        expect(exit).toStrictEqual(Exit.fail(new CallGuestNameInvalidError({ reason })));
      }
    }),
  );

  it.effect("accepts sixty characters", () =>
    Effect.gen(function* () {
      expect(yield* validateGuestName("a".repeat(60))).toBe("a".repeat(60));
    }),
  );
});

describe("guestState", () => {
  const base = { scheduledFor: SCHEDULED_FOR, startedAt: null, presentMemberCount: 0 };

  it("maps the call status, window and member presence", () => {
    const early = T - 16 * MINUTE_MS;
    const open = T - 14 * MINUTE_MS;

    expect(guestState({ call: { ...base, status: "scheduled" }, nowMs: early })).toBe("scheduled");
    expect(guestState({ call: { ...base, status: "scheduled" }, nowMs: open })).toBe("lobby");
    expect(guestState({ call: { ...base, status: "live" }, nowMs: open })).toBe("lobby");
    expect(
      guestState({ call: { ...base, status: "live", presentMemberCount: 1 }, nowMs: open }),
    ).toBe("joinable");
    expect(
      guestState({ call: { ...base, status: "scheduled", presentMemberCount: 1 }, nowMs: open }),
    ).toBe("lobby");
    expect(guestState({ call: { ...base, status: "ended" }, nowMs: open })).toBe("ended");
    expect(guestState({ call: { ...base, status: "cancelled" }, nowMs: early })).toBe("ended");
    expect(
      guestState({
        call: { ...base, scheduledFor: null, status: "live", presentMemberCount: 2 },
        nowMs: early,
      }),
    ).toBe("joinable");
  });
});

describe("call room names", () => {
  it("builds the room name", () => {
    expect(callRoomName("call")).toBe("call_call");
  });
});
