import type { CallAgendaItemWire, CallAgendaWire } from "@reintersect/effect/schema";
import type { AgendaTick } from "./agendaCheck";
import type { EchoGateReads } from "./echoReads";
import type { ListenerCall, OnLiveMinuteOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, HashMap, Option, pipe } from "effect";
import { buildAgenda } from "./agendaBuild";
import { checkAgenda } from "./agendaCheck";
import {
  claimAgenda,
  readAgenda,
  readAgendaIndex,
  writeAgenda,
  writeAgendaIndex,
} from "./agendaStore";

export interface AgendaMinuteOptions extends OnLiveMinuteOptions {
  readonly reads: EchoGateReads;
  readonly confirmed: ReadonlyArray<string>;
  readonly remembering: boolean;
}

type CoveredVia = "kept" | "model";

export interface AgendaCovering extends AgendaTick {
  readonly via: CoveredVia;
}

const PROMISE_ID_PREFIX = "promise_";

const agendaSession = Effect.fn("calls.live.agenda.session")(function* (call: ListenerCall) {
  const analytics = yield* AnalyticsService;

  return analytics.forSubject({
    memberId: call.createdByMemberId,
    orgId: call.organizationId,
    userId: call.createdByUserId,
    circleId: call.teamId,
  });
});

const bestEffort = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not capture a live agenda event", cause),
    ),
  );

const countOf = (items: ReadonlyArray<CallAgendaItemWire>, kind: CallAgendaItemWire["kind"]) =>
  Array.filter(items, (item) => item.kind === kind).length;

const allCovered = (agenda: CallAgendaWire) =>
  agenda.items.length > 0 && Array.every(agenda.items, ({ coveredAt }) => coveredAt !== null);

interface KeptPromisesOptions {
  readonly callId: string;
  readonly items: ReadonlyArray<CallAgendaItemWire>;
}

const keptPromises = Effect.fn("calls.live.agenda.keptPromises")(function* ({
  callId,
  items,
}: KeptPromisesOptions) {
  const db = yield* PrismaService;

  const memoryIds = Array.filterMap(items, ({ coveredAt, id, kind }) =>
    kind === "promise" && coveredAt === null
      ? Option.some(id.slice(PROMISE_ID_PREFIX.length))
      : Option.none(),
  );

  if (memoryIds.length === 0) return Array.empty<AgendaCovering>();

  const kept = yield* db.agentMemory.findMany({
    where: { id: { in: memoryIds }, keptAt: { not: null } },
    select: {
      id: true,
      provenance: {
        where: { callId },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { quote: true, callSegmentSeq: true },
      },
    },
  });

  return Array.map(kept, ({ id, provenance }): AgendaCovering => {
    const heard = Array.head(provenance);

    return {
      itemId: `${PROMISE_ID_PREFIX}${id}`,
      via: "kept",
      seq: pipe(
        heard,
        Option.flatMap(({ callSegmentSeq }) => Option.fromNullable(callSegmentSeq)),
        Option.getOrElse(() => -1),
      ),
      quote: pipe(
        heard,
        Option.flatMap(({ quote }) => Option.fromNullable(quote)),
        Option.getOrElse(() => ""),
      ),
    };
  });
});

export interface ApplyCoveringsOptions {
  readonly agenda: CallAgendaWire;
  readonly coverings: ReadonlyArray<AgendaCovering>;
  readonly coveredAt: Date;
}

export const applyCoverings = ({ agenda, coverings, coveredAt }: ApplyCoveringsOptions) => {
  const byItem = HashMap.fromIterable(
    Array.map(coverings, (covering) => [covering.itemId, covering] as const),
  );

  return pipe(
    agenda.items,
    Array.map((item) =>
      pipe(
        HashMap.get(byItem, item.id),
        Option.filter(() => item.coveredAt === null),
        Option.match({
          onNone: () => ({ item, via: Option.none<CoveredVia>() }),
          onSome: (covering) => ({
            item: {
              ...item,
              coveredAt,
              coveredQuote: covering.quote === "" ? null : covering.quote,
              coveredSeq: covering.seq < 0 ? null : covering.seq,
            },
            via: Option.some(covering.via),
          }),
        }),
      ),
    ),
  );
};

const startAgenda = Effect.fn("calls.live.agenda.start")(function* (options: AgendaMinuteOptions) {
  const { call, reads, remembering } = options;

  const now = new Date(yield* Clock.currentTimeMillis);
  const { agenda, index } = yield* buildAgenda({ call, now, reads, remembering });

  yield* writeAgendaIndex({ callId: call.callId, index });

  if (!(yield* claimAgenda({ callId: call.callId, agenda }))) return Option.none<CallAgendaWire>();
  if (agenda.items.length === 0) return Option.none<CallAgendaWire>();

  const session = yield* agendaSession(call);

  yield* session
    .capture("call_agenda_built", {
      $insert_id: `agenda-built-${call.callId}`,
      call_id: call.callId,
      questions: countOf(agenda.items, "question"),
      promises: countOf(agenda.items, "promise"),
      points: countOf(agenda.items, "point"),
    })
    .pipe(bestEffort);

  return Option.some(agenda);
});

interface TickAgendaOptions extends AgendaMinuteOptions {
  readonly agenda: CallAgendaWire;
}

const tickAgenda = Effect.fn("calls.live.agenda.tick")(function* (options: TickAgendaOptions) {
  const { agenda, call, confirmed, segments } = options;

  if (agenda.items.length === 0) return Option.none<CallAgendaWire>();
  if (!Array.some(agenda.items, ({ coveredAt }) => coveredAt === null)) return Option.some(agenda);

  const index = yield* readAgendaIndex(call.callId);
  const [kept, heard] = yield* Effect.all(
    [
      keptPromises({ callId: call.callId, items: agenda.items }),
      checkAgenda({ callId: call.callId, items: agenda.items, index, confirmed, segments }),
    ],
    { concurrency: "unbounded" },
  );
  const coverings = [
    ...kept,
    ...Array.map(heard, (tick): AgendaCovering => ({ ...tick, via: "model" })),
  ];
  const applied = applyCoverings({
    agenda,
    coverings,
    coveredAt: new Date(yield* Clock.currentTimeMillis),
  });
  const covered = Array.filterMap(applied, ({ item, via }) =>
    Option.map(via, (found) => ({ item, via: found })),
  );

  if (covered.length === 0) return Option.some(agenda);

  const updated = { ...agenda, items: Array.map(applied, ({ item }) => item) };
  const session = yield* agendaSession(call);

  yield* writeAgenda({ callId: call.callId, agenda: updated });
  yield* Effect.forEach(covered, ({ item, via }) =>
    session
      .capture("call_agenda_item_covered", {
        $insert_id: `agenda-${call.callId}-${item.id}`,
        call_id: call.callId,
        kind: item.kind,
        via,
      })
      .pipe(bestEffort),
  );

  if (allCovered(updated)) {
    yield* session
      .capture("call_agenda_cleared", {
        $insert_id: `agenda-cleared-${call.callId}`,
        call_id: call.callId,
        item_count: updated.items.length,
      })
      .pipe(bestEffort);
  }

  return Option.some<CallAgendaWire>(updated);
});

export const agendaMinute = Effect.fn("calls.live.agendaMinute")(
  function* (options: AgendaMinuteOptions) {
    const stored = yield* readAgenda(options.call.callId);

    return yield* Option.match(stored, {
      onNone: () => startAgenda(options),
      onSome: (agenda) => tickAgenda({ ...options, agenda }),
    });
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not keep the live agenda", { callId: call.callId, cause }).pipe(
          Effect.as(Option.none<CallAgendaWire>()),
        ),
      ),
    ),
);
