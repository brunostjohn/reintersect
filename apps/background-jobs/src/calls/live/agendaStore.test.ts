import type { CallAgendaWire } from "@reintersect/effect/schema/callLive";
import { describe, expect, it } from "@effect/vitest";
import { callLiveAgendaKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Option } from "effect";
import { claimAgenda, readAgenda, writeAgenda } from "./agendaStore";

const CALL_ID = "call_agenda_store";

const AGENDA: CallAgendaWire = {
  builtAt: new Date("2026-09-24T10:00:00.000Z"),
  items: [
    {
      id: "question_call_last_0",
      kind: "question",
      text: "Who owns the billing migration?",
      sourceLabel: "Last call · Sep 3",
      permalink: "https://app.example/recap",
      memberId: null,
      coveredAt: null,
      coveredQuote: null,
      coveredSeq: null,
    },
  ],
};

const COVERED: CallAgendaWire = {
  ...AGENDA,
  items: AGENDA.items.map((item) => ({
    ...item,
    coveredAt: new Date("2026-09-24T10:05:00.000Z"),
    coveredQuote: "Grace owns the billing migration.",
    coveredSeq: 12,
  })),
};

describe("agendaStore", () => {
  it.effect("claims the agenda once per call and reads it back with its dates", () =>
    Effect.gen(function* () {
      expect(yield* readAgenda(CALL_ID)).toStrictEqual(Option.none());
      expect(yield* claimAgenda({ callId: CALL_ID, agenda: AGENDA })).toBe(true);
      expect(yield* claimAgenda({ callId: CALL_ID, agenda: COVERED })).toBe(false);
      expect(yield* readAgenda(CALL_ID)).toStrictEqual(Option.some(AGENDA));

      yield* writeAgenda({ callId: CALL_ID, agenda: COVERED });

      expect(yield* readAgenda(CALL_ID)).toStrictEqual(Option.some(COVERED));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads an unreadable agenda as missing", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveAgendaKey(CALL_ID), "not json");

      expect(yield* readAgenda(CALL_ID)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
