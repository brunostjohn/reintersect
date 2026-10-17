import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { EchoGateReads } from "#calls/live/echoReads";
import type { OnLiveSegmentOptions } from "#calls/live/types";
import type { EchoReplayEcho, EchoReplayState } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { callLiveTopicsKey } from "@reintersect/effect/calls";
import {
  LivePrismaLayer,
  MeilisearchService,
  RedisClientService,
} from "@reintersect/effect/services";
import {
  Array,
  Clock,
  Config,
  Console,
  Duration,
  Effect,
  HashSet,
  Layer,
  Option,
  Schema,
} from "effect";
import { ECHO_THROTTLE } from "#calls/live/constants";
import { decideEcho } from "#calls/live/echoGate";
import { echoGateReadsLive } from "#calls/live/echoReads";
import { writeLiveTopics } from "#calls/live/topicsStore";
import { makeEvalProgress } from "#evals/progress";

const DEFAULT_REPORT_DIRECTORY = "../../.claude/experiments/calls-echo";
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "::1", "[::1]"];
const MILLIS_PER_SECOND = 1000;
const ECHO_TEXT_COLUMN = 110;

export class EchoReplayCallNotFoundError extends Schema.TaggedError<EchoReplayCallNotFoundError>()(
  "EchoReplayCallNotFoundError",
  { callId: Schema.String, message: Schema.String },
) {}

export class EchoReplayRemoteRedisError extends Schema.TaggedError<EchoReplayRemoteRedisError>()(
  "EchoReplayRemoteRedisError",
  { host: Schema.String, message: Schema.String },
) {}

export const EchoReplayLive = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
      MeilisearchService.Default,
      RedisClientService.Default,
    ),
  ),
);

const localRedis = Effect.gen(function* () {
  const url = yield* Config.url("REDIS_URL");

  return Array.contains(LOOPBACK_HOSTS, url.hostname)
    ? url
    : yield* new EchoReplayRemoteRedisError({
        host: url.hostname,
        message: `the replay writes the call's topics into Redis and refuses to run against ${url.hostname}: run it through pnpm stack exec`,
      });
});

const loadReplayCall = Effect.fn("evals.calls.echoReplay.load")(function* (callId: string) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({
      where: { id: callId },
      select: {
        id: true,
        organizationId: true,
        teamId: true,
        postId: true,
        transcriptVersion: true,
        summaryTranscriptVersion: true,
        startedAt: true,
        createdAt: true,
        createdBy: { select: { id: true, userId: true } },
        team: { select: { slug: true } },
      },
    })
    .pipe(
      Effect.map((row) =>
        Option.flatMap(Option.fromNullable(row), ({ teamId, postId, team, ...rest }) =>
          Option.map(
            Option.all({
              teamId: Option.fromNullable(teamId),
              postId: Option.fromNullable(postId),
              team: Option.fromNullable(team),
            }),
            (scope) => ({ ...rest, ...scope }),
          ),
        ),
      ),
    );

  if (Option.isNone(found)) {
    return yield* new EchoReplayCallNotFoundError({
      callId,
      message: `call ${callId} is not in this stack's database: restore a snapshot that holds it`,
    });
  }

  const call = found.value;
  const transcriptVersion = call.summaryTranscriptVersion ?? call.transcriptVersion;
  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion },
    orderBy: { seq: "asc" },
    select: {
      id: true,
      seq: true,
      participantId: true,
      listenSessionId: true,
      trackSid: true,
      startMs: true,
      endMs: true,
      text: true,
      participant: { select: { identity: true } },
    },
  });
  const live = Array.map(segments, ({ participant, ...segment }) => ({
    ...segment,
    participantIdentity: participant.identity,
    name: participant.identity,
    final: true,
    transcriptVersion,
  }));

  const events = Array.map(
    live,
    (segment, index): OnLiveSegmentOptions => ({
      callId: call.id,
      organizationId: call.organizationId,
      teamId: call.teamId,
      postId: call.postId,
      teamSlug: call.team.slug,
      transcriptVersion,
      createdByMemberId: call.createdBy.id,
      createdByUserId: call.createdBy.userId,
      segment,
      window: Array.take(live, index + 1),
    }),
  );

  return { callStartedAtMs: (call.startedAt ?? call.createdAt).getTime(), events };
});

const EMPTY_REPLAY: EchoReplayState = {
  alreadyEchoed: HashSet.empty<string>(),
  decided: 0,
  echoes: [],
  quietUntilMs: 0,
  throttled: 0,
};

interface ReplayedEchoOptions {
  readonly atMs: number;
  readonly callStartedAtMs: number;
  readonly echo: CallEchoWire;
}

const replayedEcho = ({ atMs, callStartedAtMs, echo }: ReplayedEchoOptions): EchoReplayEcho => ({
  atMs,
  afterCallStart: echo.observedAt.getTime() > callStartedAtMs,
  kind: echo.kind,
  text: echo.text,
  sourceLabel: echo.sourceLabel,
});

interface ReplayStepOptions {
  readonly callStartedAtMs: number;
  readonly event: OnLiveSegmentOptions;
  readonly reads: EchoGateReads;
  readonly state: EchoReplayState;
}

const replayStep = Effect.fn("evals.calls.echoReplay.step")(function* ({
  callStartedAtMs,
  event,
  reads,
  state,
}: ReplayStepOptions) {
  if (event.segment.endMs < state.quietUntilMs) {
    return { ...state, throttled: state.throttled + 1 };
  }

  const decided = yield* decideEcho({
    alreadyEchoed: state.alreadyEchoed,
    budget: Duration.infinity,
    event,
    kept: Effect.succeedNone,
    reads,
    room: Effect.succeedNone,
  });

  return Option.match(decided, {
    onNone: () => ({ ...state, decided: state.decided + 1 }),
    onSome: (echo): EchoReplayState => ({
      alreadyEchoed: HashSet.add(state.alreadyEchoed, echo.id),
      decided: state.decided + 1,
      echoes: Array.append(
        state.echoes,
        replayedEcho({ atMs: event.segment.endMs, callStartedAtMs, echo }),
      ),
      quietUntilMs: event.segment.endMs + Duration.toMillis(ECHO_THROTTLE),
      throttled: state.throttled,
    }),
  });
});

const clock = (atMs: number) => {
  const seconds = Math.floor(atMs / MILLIS_PER_SECOND);

  return `${String(Math.floor(seconds / 60)).padStart(3, " ")}:${String(seconds % 60).padStart(2, "0")}`;
};

const echoLine = ({ afterCallStart, atMs, kind, text }: EchoReplayEcho) =>
  `${clock(atMs)}  ${kind.padEnd(10)}  ${afterCallStart ? "[after the call started] " : ""}${text.replace(/\s+/gu, " ").slice(0, ECHO_TEXT_COLUMN)}`;

export interface RunEchoReplayOptions {
  readonly callId: string;
  readonly topics: ReadonlyArray<string>;
  readonly out: Option.Option<string>;
}

export const runEchoReplay = Effect.fn("evals.calls.echoReplay")(function* ({
  callId,
  topics,
  out,
}: RunEchoReplayOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const redis = yield* RedisClientService;

  yield* localRedis;
  const reads = yield* echoGateReadsLive;
  const { callStartedAtMs, events } = yield* loadReplayCall(callId);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const progress = yield* makeEvalProgress("calls echo replay", events.length);

  yield* redis.unlink([callLiveTopicsKey(callId)]);
  yield* writeLiveTopics({ callId, topics, atMs: startedAtMs });
  const replayed = yield* Effect.reduce(events, EMPTY_REPLAY, (state, event) =>
    replayStep({ callStartedAtMs, event, reads, state }).pipe(
      Effect.tap(() => progress.step(String(event.segment.seq))),
    ),
  );
  const report = {
    mode: "echo-replay" as const,
    createdAt: new Date(startedAtMs).toISOString(),
    callId,
    topics,
    diagnostic: {
      modelCalls: 0 as const,
      budget: "none" as const,
      keptDetection: false,
      roomRelationship: false,
    },
    segments: events.length,
    decided: replayed.decided,
    throttled: replayed.throttled,
    shown: replayed.echoes.length,
    afterCallStart: Array.filter(replayed.echoes, ({ afterCallStart }) => afterCallStart).length,
    echoes: replayed.echoes,
  };
  const reportPath = Option.getOrElse(out, () =>
    path.join(DEFAULT_REPORT_DIRECTORY, `${callId}-${startedAtMs}.json`),
  );

  yield* fileSystem.makeDirectory(path.dirname(reportPath), { recursive: true });
  yield* fileSystem.writeFileString(reportPath, JSON.stringify(report, null, 2));
  yield* Console.log(
    [
      `call ${callId}: ${report.segments} segments, ${report.decided} decided, ${report.throttled} throttled, ${report.shown} echoes`,
      ...Array.map(replayed.echoes, echoLine),
      `report ${reportPath}`,
    ].join("\n"),
  );
});
