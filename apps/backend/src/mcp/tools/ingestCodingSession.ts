import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { containsSecretShape, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
} from "@reintersect/background-jobs/ai/tools";
import { MemoryScheduling } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { CodingSessionScopeChanged } from "#mcp/tools/codingRecall";
import { BRANCH_MAX_CHARS, CodingAgentHost } from "#mcp/tools/codingSession";

const HOST_SESSION_ID_MAX_CHARS = 128;
const EVENT_TEXT_MAX_CHARS = 20_000;
const EVENTS_MAX = 200;

const CodingSessionEvent = Schema.Struct({
  seq: Schema.propertySignature(
    Schema.Int.pipe(Schema.greaterThanOrEqualTo(0), Schema.annotations({ jsonSchema: {} })),
  ).annotations({
    description:
      "The position of this event in the session, counting from 0 and never reused. Events already stored under the same number are ignored.",
  }),
  role: Schema.Literal("person", "agent", "evidence").annotations({
    description:
      "Who produced the event: person for what the developer typed, agent for what the coding agent answered, evidence for a command it ran or a file it touched.",
  }),
  text: Schema.propertySignature(
    Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(EVENT_TEXT_MAX_CHARS)),
  ).annotations({ description: "The event text. Never send file contents or secret values." }),
  observedAt: Schema.propertySignature(Schema.DateFromString).annotations({
    description: "When the event happened, as an ISO 8601 timestamp.",
  }),
}).annotations({ description: "One event from the local coding session." });

export const IngestCodingSession = Tool.make("IngestCodingSession", {
  description:
    "Record a batch of events from a local coding session so Reintersect can later turn what it taught into repository knowledge and the developer's own preferences. The Reintersect coding-agent plugin calls this from its session hooks; you rarely call it yourself. Events are stored under the session's own numbering, so resending a batch stores nothing twice.",
  parameters: {
    host: CodingAgentHost.annotations({
      description: "The coding agent the session ran in.",
    }),
    hostSessionId: Schema.propertySignature(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(HOST_SESSION_ID_MAX_CHARS)),
    ).annotations({
      description:
        "The host's own identifier for this session. The same identifier continues the same session instead of starting a new one.",
    }),
    repository: Schema.optional(RepositoryFullName).annotations({
      description: REPOSITORY_FULL_NAME_DESCRIPTION,
    }),
    branch: Schema.optional(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(BRANCH_MAX_CHARS)),
    ).annotations({ description: "The git branch checked out for this session." }),
    scopeKey: Schema.optional(Schema.String.pipe(Schema.maxLength(256))).annotations({
      description:
        "The authenticated scope key returned by RecallForCodingSession when these events were captured. A mismatch rejects the upload.",
    }),
    events: Schema.propertySignature(
      Schema.Array(CodingSessionEvent).pipe(Schema.minItems(1), Schema.maxItems(EVENTS_MAX)),
    ).annotations({
      description: "The events to record, in the order they happened.",
    }),
    final: Schema.optional(Schema.Boolean).annotations({
      description:
        "Set to true when the coding session is ending or about to compact its context, so Reintersect learns from it within seconds instead of waiting for the session to go quiet. Leave it out for uploads made while the session continues.",
    }),
  },
  success: Schema.Struct({ sessionId: Schema.String }),
  failure: Schema.Any,
  dependencies: [
    PrismaService,
    CurrentUser,
    MemoryRepositoryAccess,
    AnalyticsService,
    MemoryScheduling,
  ],
})
  .annotate(Tool.Title, "Ingest Coding Session")
  .annotate(InvocationStatus, {
    invoking: "Saving the coding session",
    invoked: "Saved the coding session",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const admittedCodingSessionEvents = (
  events: ReadonlyArray<typeof CodingSessionEvent.Type>,
) =>
  Array.filterMap(events, (event) =>
    pipe(
      redactSecrets(event.text, []).trim(),
      Option.liftPredicate((text) => text.length > 0 && !containsSecretShape(text)),
      Option.map((text) => ({ ...event, text })),
    ),
  );

const unscheduled = (cause: unknown) =>
  Effect.logWarning("Could not schedule the coding session memory extraction", { cause });

export const IngestCodingSessionLive = Effect.fn("mcp.IngestCodingSessionLive")(function* ({
  branch,
  events,
  final = false,
  host,
  hostSessionId,
  repository,
  scopeKey,
}: Tool.Parameters<typeof IngestCodingSession>): EffectToolFn<typeof IngestCodingSession> {
  const db = yield* PrismaService;
  const user = yield* CurrentUser;
  const access = yield* MemoryRepositoryAccess;
  const analytics = yield* AnalyticsService;
  const scheduling = yield* MemoryScheduling;

  if (scopeKey !== undefined && scopeKey !== `${user.orgId}:${user.memberId}`) {
    return yield* new CodingSessionScopeChanged({
      message:
        "The workspace or account changed. These captured events remain bound to their original scope.",
    });
  }

  const repositoryId = yield* Option.match(Option.fromNullable(repository), {
    onNone: () => Effect.succeedNone,
    onSome: (fullName) => access.repositoryIdByFullName({ fullName, orgId: user.orgId }),
  });
  const admitted = admittedCodingSessionEvents(events);
  const lastEventAt = new Date(
    Math.max(...Array.map(events, ({ observedAt }) => observedAt.getTime())),
  );
  const session = yield* db.agentCodingSession.upsert({
    where: {
      organizationId_memberId_host_hostSessionId: {
        organizationId: user.orgId,
        memberId: user.memberId,
        host,
        hostSessionId,
      },
    },
    create: {
      organizationId: user.orgId,
      memberId: user.memberId,
      host,
      hostSessionId,
      repositoryId: Option.getOrNull(repositoryId),
      repositoryFullName: repository ?? null,
      branch: branch ?? null,
      lastEventAt,
    },
    update: {
      lastEventAt,
      ...(branch === undefined ? {} : { branch }),
      ...(repository === undefined ? {} : { repositoryFullName: repository }),
      ...(Option.isNone(repositoryId) ? {} : { repositoryId: repositoryId.value }),
    },
    select: { id: true, extractedThroughSeq: true },
  });

  if (admitted.length > 0) {
    yield* db.agentCodingSessionEvent.createMany({
      data: admitted.map(({ observedAt, role, seq, text }) => ({
        sessionId: session.id,
        seq,
        role,
        text,
        observedAt,
      })),
      skipDuplicates: true,
    });
  }

  const oldestPending = yield* db.agentCodingSessionEvent
    .findFirst({
      where: { sessionId: session.id, seq: { gt: session.extractedThroughSeq } },
      orderBy: { seq: "asc" },
      select: { observedAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(oldestPending, {
    onNone: () => Effect.void,
    onSome: ({ observedAt }) =>
      scheduling
        .scheduleIngestedCodingSessionExtraction({
          final,
          oldestPendingAt: observedAt,
          organizationId: user.orgId,
          sessionId: session.id,
        })
        .pipe(Effect.catchTags({ AddJobError: unscheduled, GetQueueError: unscheduled })),
  });
  yield* analytics.forSubject(user).capture("coding_session_ingested", {
    $insert_id: `coding-session-ingested-${session.id}-${lastEventAt.getTime()}`,
    host,
    event_count: admitted.length,
    repository_id: Option.getOrUndefined(repositoryId),
  });

  return { sessionId: session.id };
});
