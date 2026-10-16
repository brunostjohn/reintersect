import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, isUsableAppInstall } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { scheduleMemoryFollowup } from "#memory/followups";
import { mirrorMemoryText } from "#memory/mirrorText";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const RecordAppMemoryPayload = Schema.Struct({
  installId: Schema.String,
  nonce: Schema.String,
  text: Schema.String,
  circleId: Schema.optional(Schema.String),
  aboutMemberId: Schema.optional(Schema.String),
  source: Schema.optional(Schema.Struct({ url: Schema.String, title: Schema.String })),
  requestedAt: Schema.DateFromNumber,
});

export type RecordAppMemoryRequest = typeof RecordAppMemoryPayload.Type;

const SUBJECT_SELECT = { id: true, userId: true } as const;

const INSTALL_SELECT = {
  id: true,
  appId: true,
  organizationId: true,
  kind: true,
  memberId: true,
  status: true,
  app: { select: { archivedAt: true } },
  member: { select: SUBJECT_SELECT },
  installedByMember: { select: SUBJECT_SELECT },
} as const satisfies Prisma.AppInstallSelect;

type MemoryInstall = Prisma.AppInstallGetPayload<{ select: typeof INSTALL_SELECT }>;

const skipped = (reason: "install_inactive" | "feature_disabled" | "target_removed") => ({
  status: "skipped" as const,
  reason,
});

const subjectOf = (install: MemoryInstall) =>
  Option.fromNullable(install.kind === "DevMember" ? install.member : install.installedByMember);

const loadLiveInstall = Effect.fn("appMemories.loadInstall")(function* (installId: string) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findUnique({
    where: { id: installId },
    select: INSTALL_SELECT,
  });

  return Option.filter(Option.fromNullable(install), isUsableAppInstall);
});

const resolveScope = Effect.fn("appMemories.resolveScope")(function* (
  install: MemoryInstall,
  circleId: string | undefined,
) {
  const db = yield* PrismaService;

  const { organizationId } = install;

  if (install.kind === "DevMember") {
    return Option.map(
      Option.fromNullable(install.memberId),
      (memberId): MemoryScope => ({ kind: "member", organizationId, memberId }),
    );
  }
  if (circleId === undefined)
    return Option.some<MemoryScope>({ kind: "workspace", organizationId });

  const circle = yield* db.team.findFirst({
    where: { id: circleId, orgId: organizationId },
    select: { id: true },
  });

  return Option.map(
    Option.fromNullable(circle),
    ({ id }): MemoryScope => ({ kind: "circle", organizationId, teamId: id }),
  );
});

const resolveSubjectMember = Effect.fn("appMemories.resolveSubjectMember")(function* (
  organizationId: string,
  memberId: string | undefined,
) {
  const db = yield* PrismaService;

  if (memberId === undefined) return null;

  const member = yield* db.member.findFirst({
    where: { id: memberId, organizationId, deactivated: false },
    select: { id: true },
  });

  return member?.id ?? null;
});

const scopeKindOf = (scope: MemoryScope) =>
  Match.value(scope.kind).pipe(
    Match.when("circle", () => "circle" as const),
    Match.when("workspace", () => "workspace" as const),
    Match.orElse(() => "member" as const),
  );

export const recordAppMemory = Effect.fn("appMemories.record")(function* (
  request: RecordAppMemoryRequest,
) {
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const found = yield* loadLiveInstall(request.installId);

  if (Option.isNone(found)) return skipped("install_inactive");

  const install = found.value;
  const subject = subjectOf(install);
  const enabled = yield* memoryEnabled({
    organizationId: install.organizationId,
    userId: Option.getOrUndefined(Option.map(subject, ({ userId }) => userId)),
  });

  if (!enabled) {
    yield* logMemoryOff({ job: "record-app-memory", organizationId: install.organizationId });

    return skipped("feature_disabled");
  }

  const target = yield* resolveScope(install, request.circleId);

  if (Option.isNone(target)) return skipped("target_removed");

  const scope = target.value;
  const aboutMemberId = yield* resolveSubjectMember(install.organizationId, request.aboutMemberId);
  const recorded = yield* agentMemory.record({
    extractionVersion: null,
    organizationId: install.organizationId,
    operations: [
      {
        operation: "add",
        memory: {
          scope,
          kind: "knowledge",
          text: mirrorMemoryText(request.text),
          salience: "useful",
          aboutMemberId,
          validUntil: null,
          dueAt: null,
          tag: null,
          entities: [],
          relations: [],
          extractionVersion: null,
          recordedAt: request.requestedAt,
          provenance: [
            {
              source: {
                sourceKind: "app",
                appInstallId: install.id,
                nonce: request.nonce,
                externalUrl: request.source?.url,
                externalTitle: request.source?.title,
              },
              authorMemberId: null,
              observedAt: request.requestedAt,
              quote: null,
            },
          ],
        },
      },
    ],
  });

  yield* Effect.forEach(
    recorded.added,
    ({ id }) => searchSync.scheduleMemorySync(id).pipe(scheduleMemoryFollowup),
    { concurrency: 1, discard: true },
  );
  yield* memoryScheduling
    .scheduleProfileRefresh({ organizationId: install.organizationId, scopeKey: scopeKey(scope) })
    .pipe(
      scheduleMemoryFollowup,
      Effect.when(() => Array.isNonEmptyReadonlyArray(recorded.touchedScopes)),
    );

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: ({ id, userId }) =>
      analytics
        .forSubject({ memberId: id, orgId: install.organizationId, userId })
        .capture("app_memory_written", {
          $insert_id: `app-memory-written-${install.id}-${request.nonce}`,
          app_id: install.appId,
          install_id: install.id,
          install_kind: install.kind === "DevMember" ? "dev" : "workspace",
          scope_kind: scopeKindOf(scope),
          has_subject_member: aboutMemberId !== null,
          has_source: request.source !== undefined,
        }),
  }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(recorded.added)),
    logAndIgnoreFailure({
      label: "Could not capture the app memory write",
      context: { installId: install.id },
    }),
  );

  return { status: "succeeded" as const, added: recorded.added.length };
});

export const RecordAppMemory = createJob({
  id: "record-app-memory",
  payload: RecordAppMemoryPayload,
  concurrency: 4,
  run: Effect.fn("jobs.recordAppMemory")(function* (request) {
    yield* recordAppMemory(request);
  }),
});
