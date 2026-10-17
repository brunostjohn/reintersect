import type { EchoCitation, NewestProvenanceOptions } from "./echoReads";
import type { MissingEchoOptions } from "./missing";
import type { AbsentMemberTopics } from "./nudgeGate";
import { describe, expect, it } from "@effect/vitest";
import { claimNudge } from "@reintersect/effect/calls";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, HashSet, Option } from "effect";
import { missingEcho } from "./missing";

const CALL_ID = "call_missing_1";

const CITATION: EchoCitation = {
  observedAt: new Date("2026-09-03T15:02:00.000Z"),
  permalink: "https://app.example/circles/all-hands/conversation/post_1",
  quote: "Nadia owns billing end to end now.",
  sourceLabel: "Conversation · Billing handover",
};

const NADIA: AbsentMemberTopics = {
  memberId: "mem_nadia",
  firstName: "Nadia",
  away: false,
  entities: ["billing"],
  ownerships: [{ relation: "owns", entity: "billing", object: "Billing", memoryId: "mem_owns" }],
};

const cited: MissingEchoOptions["reads"] = {
  newestProvenance: ({ memoryId }: NewestProvenanceOptions) =>
    Effect.succeed(memoryId === "mem_owns" ? Option.some(CITATION) : Option.none()),
};

const options = (overrides: Partial<MissingEchoOptions> = {}): MissingEchoOptions => ({
  absent: [NADIA],
  alreadyEchoed: HashSet.empty(),
  callId: CALL_ID,
  confirmed: ["billing"],
  nudged: HashSet.empty(),
  reads: cited,
  teamId: "team_1",
  ...overrides,
});

describe("missingEcho", () => {
  it.effect("says who owns the topic and isn't here, with the source and the ask", () =>
    Effect.gen(function* () {
      expect(Option.getOrThrow(yield* missingEcho(options()))).toStrictEqual({
        id: `${CALL_ID}_missing_mem_nadia`,
        kind: "missing",
        text: "Nadia owns Billing and isn't here",
        quote: CITATION.quote,
        permalink: CITATION.permalink,
        observedAt: CITATION.observedAt,
        sourceLabel: CITATION.sourceLabel,
        memberId: "mem_nadia",
        action: "askToJoin",
        atMs: null,
      });
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect.each([
    { case: "the topic is not one they own", overrides: { confirmed: ["pricing page"] } },
    { case: "they stepped out of the room", overrides: { absent: [{ ...NADIA, away: true }] } },
    { case: "this minute already nudged them", overrides: { nudged: HashSet.make("mem_nadia") } },
    {
      case: "the room already heard it for them",
      overrides: { alreadyEchoed: HashSet.make(`${CALL_ID}_missing_mem_nadia`) },
    },
    {
      case: "the relation cannot be cited",
      overrides: { reads: { newestProvenance: () => Effect.succeedNone } },
    },
  ])("stays silent when $case", ({ overrides }) =>
    Effect.gen(function* () {
      expect(yield* missingEcho(options(overrides))).toStrictEqual(Option.none());
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("never names a member an earlier minute or a member already nudged", () =>
    Effect.gen(function* () {
      yield* claimNudge({ callId: CALL_ID, memberId: "mem_nadia" });

      expect(yield* missingEcho(options())).toStrictEqual(Option.none());
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("moves on to the next owner when the first one was already nudged", () =>
    Effect.gen(function* () {
      yield* claimNudge({ callId: CALL_ID, memberId: "mem_nadia" });

      const omar: AbsentMemberTopics = { ...NADIA, memberId: "mem_omar", firstName: "Omar" };
      const echo = yield* missingEcho(options({ absent: [NADIA, omar] }));

      expect(Option.map(echo, ({ memberId, text }) => ({ memberId, text }))).toStrictEqual(
        Option.some({ memberId: "mem_omar", text: "Omar owns Billing and isn't here" }),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
