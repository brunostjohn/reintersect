import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { CallHit } from "@reintersect/effect/services";
import type { EchoCitation, EchoGateReads, OpenCommitment } from "./echoReads";
import type { KeptMatch } from "./kept";
import type { RoomRelationship } from "./relationshipReads";
import type { OnLiveSegmentOptions } from "./types";
import { Array, type Duration, Effect, HashSet, Option, Order, pipe } from "effect";
import { debriefContentTokens } from "#calls/debrief/tokens";
import { safeText } from "#memory/callTurns";
import {
  ECHO_BUDGET,
  ECHO_ENTITY_COVERAGE_WEIGHT,
  ECHO_FILLER_WORDS,
  ECHO_MIN_SCORE,
  ECHO_MIN_SHARED_ENTITIES,
  ECHO_MIN_WINDOW_CHARS,
  ECHO_PAST_CALL_MIN_MINUTES,
  ECHO_PAST_CALL_MIN_SCORE,
  ECHO_SEARCH_TERM_LIMIT,
  ECHO_TEXT_COVERAGE_WEIGHT,
} from "./constants";
import { echoIdFor, withoutCommitmentOwner } from "./echoCopy";
import { pastCallEcho } from "./pastCall";
import { recentSegments, relationshipEcho } from "./relationshipEcho";
import { readLiveTopics } from "./topicsStore";

export interface DecideEchoOptions {
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly budget?: Duration.Duration;
  readonly event: OnLiveSegmentOptions;
  readonly kept: Effect.Effect<Option.Option<KeptMatch>>;
  readonly reads: EchoGateReads;
  readonly room?: Effect.Effect<Option.Option<RoomRelationship>>;
}

type EchoableMemory = RetrievedMemory & { readonly kind: "decision" | "commitment" };

interface ScoredMemory {
  readonly memory: EchoableMemory;
  readonly score: number;
}

const byScoreDescending = Order.reverse(
  Order.mapInput(Order.number, ({ score }: { readonly score: number }) => score),
);

const isEchoable = (memory: RetrievedMemory): memory is EchoableMemory =>
  memory.kind === "decision" || memory.kind === "commitment";

const WHITESPACE = /\s+/u;

const recentText = (event: OnLiveSegmentOptions) =>
  pipe(
    recentSegments(event),
    Array.map(({ text }) => text),
    Array.join(" "),
    safeText,
  );

const citedEcho = (
  echo: Omit<CallEchoWire, keyof EchoCitation | "memberId" | "action" | "atMs">,
  citation: EchoCitation,
) => ({
  ...echo,
  memberId: null,
  action: null,
  atMs: null,
  observedAt: citation.observedAt,
  permalink: citation.permalink,
  quote: citation.quote,
  sourceLabel: citation.sourceLabel,
});

const echoWords = (text: string) =>
  HashSet.difference(debriefContentTokens(text), ECHO_FILLER_WORDS);

const searchTerms = (phrases: ReadonlyArray<string>) =>
  pipe(
    phrases,
    Array.flatMap((phrase) => phrase.toLowerCase().split(WHITESPACE)),
    Array.filter((term) => term.length > 0),
    Array.dedupe,
    Array.take(ECHO_SEARCH_TERM_LIMIT),
    Array.join(" "),
  );

interface ScoreMemoriesOptions {
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly callId: string;
  readonly confirmed: ReadonlyArray<string>;
  readonly memories: ReadonlyArray<RetrievedMemory>;
  readonly text: string;
}

const bestMemory = ({ alreadyEchoed, callId, confirmed, memories, text }: ScoreMemoriesOptions) => {
  const spoken = echoWords(text);
  const named = HashSet.fromIterable(confirmed);

  return pipe(
    memories,
    Array.filter(isEchoable),
    Array.filter(
      ({ id, kind }) => !HashSet.has(alreadyEchoed, echoIdFor({ callId, kind, sourceId: id })),
    ),
    Array.filterMap((memory) => {
      const shared = Array.filter(memory.entities, (name) => HashSet.has(named, name)).length;

      if (shared < ECHO_MIN_SHARED_ENTITIES) return Option.none();

      const said = HashSet.difference(
        echoWords(memory.kind === "commitment" ? withoutCommitmentOwner(memory.text) : memory.text),
        debriefContentTokens(Array.join(memory.entities, " ")),
      );
      const textShare =
        HashSet.size(said) === 0
          ? 0
          : HashSet.size(HashSet.intersection(spoken, said)) / HashSet.size(said);
      const score =
        (ECHO_ENTITY_COVERAGE_WEIGHT * shared) / memory.entities.length +
        ECHO_TEXT_COVERAGE_WEIGHT * textShare;

      return Option.liftPredicate<ScoredMemory>({ memory, score }, () => score >= ECHO_MIN_SCORE);
    }),
    Array.sort(byScoreDescending),
    Array.head,
    Option.map(({ memory }) => memory),
  );
};

interface BestPastCallOptions {
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly callId: string;
  readonly hits: ReadonlyArray<CallHit>;
}

const bestPastCall = ({ alreadyEchoed, callId, hits }: BestPastCallOptions) =>
  pipe(
    hits,
    Array.filter(
      (hit) =>
        hit.score >= ECHO_PAST_CALL_MIN_SCORE &&
        !HashSet.has(alreadyEchoed, echoIdFor({ callId, kind: "pastCall", sourceId: hit.callId })),
    ),
    Array.sort(byScoreDescending),
    Array.head,
  );

const orElseEcho = <E, R>(
  first: Effect.Effect<Option.Option<CallEchoWire>, E, R>,
  second: () => Effect.Effect<Option.Option<CallEchoWire>, E, R>,
) => Effect.flatMap(first, (found) => (Option.isSome(found) ? Effect.succeed(found) : second()));

interface KeptEchoOptions {
  readonly callId: string;
  readonly commitment: OpenCommitment;
  readonly reads: EchoGateReads;
  readonly teamId: string;
}

const keptEcho = Effect.fn("calls.live.echoGate.kept")(function* ({
  callId,
  commitment,
  reads,
  teamId,
}: KeptEchoOptions) {
  const citation = yield* reads.newestProvenance({ memoryId: commitment.id, teamId });
  const echo = {
    id: echoIdFor({ callId, kind: "kept", sourceId: commitment.id }),
    kind: "kept" as const,
    text: withoutCommitmentOwner(commitment.text),
  };

  return Option.map(citation, (found): CallEchoWire => citedEcho(echo, found));
});

const gatherEcho = Effect.fn("calls.live.echoGate.gather")(function* ({
  alreadyEchoed,
  event,
  kept,
  reads,
  room = Effect.succeedNone,
}: DecideEchoOptions) {
  const { callId, organizationId, teamId } = event;
  const text = recentText(event);
  const topics = yield* readLiveTopics(callId);
  const roomText = Array.join([text, ...Array.map(topics, safeText)], ". ");
  const subject = {
    memberId: event.createdByMemberId,
    orgId: organizationId,
    userId: event.createdByUserId,
  };
  const confirmed =
    text.length >= ECHO_MIN_WINDOW_CHARS
      ? yield* reads.confirmEntities({
          nameForms: "people",
          organizationId,
          teamId,
          text: roomText,
        })
      : Array.empty<string>();
  const searchable = confirmed.length >= ECHO_MIN_SHARED_ENTITIES;
  const query = searchTerms([...confirmed, ...Array.map(topics, safeText)]);
  const [heard, memories, pastCalls, known] = yield* Effect.all(
    [
      kept,
      searchable
        ? reads.retrieveMemories({ entities: confirmed, organizationId, query, subject, teamId })
        : Effect.succeed(Array.empty<RetrievedMemory>()),
      searchable
        ? reads.searchPastCalls({ callId, organizationId, query, teamId })
        : Effect.succeed(Array.empty<CallHit>()),
      room,
    ],
    { concurrency: "unbounded" },
  );

  const unechoedKept = Option.filter(
    heard,
    ({ commitment }) =>
      !HashSet.has(alreadyEchoed, echoIdFor({ callId, kind: "kept", sourceId: commitment.id })),
  );
  const memory = bestMemory({ alreadyEchoed, callId, confirmed, memories, text: roomText });
  const pastCall = bestPastCall({ alreadyEchoed, callId, hits: pastCalls });
  const fromRoom = Effect.succeed(
    Option.flatMap(known, (found) => relationshipEcho({ alreadyEchoed, event, room: found })),
  );

  const fromMemory = Option.match(memory, {
    onNone: () => Effect.succeed(Option.none<CallEchoWire>()),
    onSome: (found) =>
      reads.newestProvenance({ memoryId: found.id, teamId }).pipe(
        Effect.map(
          Option.map(
            (citation): CallEchoWire =>
              citedEcho(
                {
                  id: echoIdFor({ callId, kind: found.kind, sourceId: found.id }),
                  kind: found.kind,
                  text:
                    found.kind === "commitment" ? withoutCommitmentOwner(found.text) : found.text,
                },
                citation,
              ),
          ),
        ),
      ),
  });
  const fromPastCall = () =>
    Option.match(pastCall, {
      onNone: () => Effect.succeed(Option.none<CallEchoWire>()),
      onSome: (hit) =>
        reads.pastCallMinutes({ callId: hit.callId, entities: confirmed }).pipe(
          Effect.map((found) =>
            pipe(
              found,
              Option.filter(({ minutes }) => minutes >= ECHO_PAST_CALL_MIN_MINUTES),
              Option.map((details) => pastCallEcho({ callId, details, hit })),
            ),
          ),
        ),
    });

  return yield* Option.match(unechoedKept, {
    onNone: () => orElseEcho(fromRoom, () => orElseEcho(fromMemory, fromPastCall)),
    onSome: ({ commitment }) => keptEcho({ callId, commitment, reads, teamId }),
  });
});

export const decideEcho = Effect.fn("calls.live.decideEcho")(function* (
  options: DecideEchoOptions,
) {
  const decided = yield* gatherEcho(options).pipe(
    Effect.timeoutOption(options.budget ?? ECHO_BUDGET),
  );

  yield* Effect.annotateCurrentSpan({
    "calls.echo.timed_out": Option.isNone(decided),
    "calls.echo.kind": pipe(
      decided,
      Option.flatten,
      Option.map(({ kind }) => kind),
      Option.getOrElse(() => "none"),
    ),
  });

  return Option.flatten(decided);
});
