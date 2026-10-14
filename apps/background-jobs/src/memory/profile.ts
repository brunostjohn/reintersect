import type {
  MemoryKind,
  MemoryRow,
  MemoryScope,
  MemoryScopeKind,
  MemorySubject,
  ProfileSummaryKind,
  ScopeProfile,
} from "@reintersect/agent-memory";
import type { MemoryProfileKindGroup } from "@reintersect/agent-memory/prompts";
import type { GeneratedProfileSummary, ProfileSummaryOutcome } from "#memory/profileSummary";
import {
  AgentMemory,
  containsSecretShape,
  MEMORY_KINDS,
  PROFILE_PROMPT_VERSION,
  profileFallbackSummary,
  scopeKey,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, pipe } from "effect";
import { generateProfileSummary } from "#memory/profileSummary";
import { GithubCoding } from "#services/githubCoding";

const PROFILE_MEMORY_LIMIT = 120;
const PROFILE_MEMORY_CHAR_CAP = 300;
const PROFILE_PAYLOAD_CHAR_CAP = 12_000;
const PROFILE_SUMMARY_CHAR_CAP = 2000;

interface ProfileFact {
  readonly kind: MemoryKind;
  readonly text: string;
  readonly recordedOn: string;
  readonly validUntil: string | null;
}

interface WrittenSummary {
  readonly model: string | null;
  readonly summary: string;
  readonly summaryKind: ProfileSummaryKind;
}

const day = (value: Date) => value.toISOString().slice(0, 10);

const clip = (value: string, cap: number) =>
  value.length > cap ? `${value.slice(0, cap - 1).trimEnd()}…` : value;

const toFact = (row: MemoryRow): ProfileFact => ({
  kind: row.kind,
  text: clip(row.text, PROFILE_MEMORY_CHAR_CAP),
  recordedOn: day(row.createdAt),
  validUntil: row.validUntil === null ? null : day(row.validUntil),
});

const withinPayloadBudget = (facts: ReadonlyArray<ProfileFact>) =>
  Array.reduce(facts, { chars: 0, kept: Array.empty<ProfileFact>() }, (budget, fact) =>
    budget.chars + fact.text.length > PROFILE_PAYLOAD_CHAR_CAP
      ? budget
      : { chars: budget.chars + fact.text.length, kept: [...budget.kept, fact] },
  ).kept;

const groupByKind = (facts: ReadonlyArray<ProfileFact>) =>
  pipe(
    MEMORY_KINDS,
    Array.filterMap((kind) =>
      pipe(
        facts,
        Array.filter((fact) => fact.kind === kind),
        Array.match({
          onEmpty: () => Option.none<MemoryProfileKindGroup>(),
          onNonEmpty: (memories) =>
            Option.some<MemoryProfileKindGroup>({
              kind,
              memories: Array.map(memories, ({ recordedOn, text, validUntil }) => ({
                recordedOn,
                text,
                validUntil,
              })),
            }),
        }),
      ),
    ),
  );

const repositoryAccessible = Effect.fn("memory.profile.repositoryAccessible")(function* ({
  organizationId,
  repositoryId,
}: {
  readonly organizationId: string;
  readonly repositoryId: string;
}) {
  const github = yield* GithubCoding;

  return yield* github.accessRepository({ orgId: organizationId, repositoryId }).pipe(
    Effect.as(true),
    Effect.catchTags({
      CodingRepositoryNotFoundError: () =>
        Effect.logInfo("Skipped a repository memory profile the workspace can no longer read", {
          organizationId,
          repositoryId,
        }).pipe(Effect.as(false)),
      CodingGithubUnavailableError: (error) =>
        Effect.logWarning("Refreshing a repository memory profile without a GitHub access check", {
          message: error.message,
          operation: error.operation,
          organizationId,
          repositoryId,
        }).pipe(Effect.as(true)),
    }),
  );
});

const scopeAccessible = (scope: MemoryScope) =>
  scope.kind === "repository"
    ? repositoryAccessible({
        organizationId: scope.organizationId,
        repositoryId: scope.repositoryId,
      })
    : Effect.succeed(true);

const scopeTargets = Match.type<MemoryScope>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: ({ memberId }) => ({ target_member_id: memberId }),
    circle: ({ teamId }) => ({ target_circle_id: teamId }),
    workspace: () => ({}),
    repository: ({ repositoryId }) => ({ repository_id: repositoryId }),
    pair: () => ({}),
  }),
);

const routingProperties = (outcome: Option.Option<ProfileSummaryOutcome>) => ({
  billed_to: Option.getOrUndefined(Option.map(outcome, ({ billedTo }) => billedTo)),
  model_provider: Option.getOrUndefined(
    Option.flatMap(outcome, ({ generated }) =>
      Option.map(generated, ({ modelProvider }) => modelProvider),
    ),
  ),
  subscription_fallback_reason: Option.getOrUndefined(
    Option.flatMap(outcome, ({ fallbackReason }) => Option.fromNullable(fallbackReason)),
  ),
});

const MEMBER_SUBJECT_SELECT = { id: true, userId: true } as const;

const profileSubject = Effect.fn("memory.profile.subject")(function* (scope: MemoryScope) {
  const db = yield* PrismaService;

  const asSubject = (member: { readonly id: string; readonly userId: string }): MemorySubject => ({
    memberId: member.id,
    orgId: scope.organizationId,
    userId: member.userId,
  });

  if (scope.kind === "member") {
    return yield* db.member
      .findFirst({
        where: { id: scope.memberId, organizationId: scope.organizationId, deactivated: false },
        select: MEMBER_SUBJECT_SELECT,
      })
      .pipe(Effect.map(Option.fromNullable), Effect.map(Option.map(asSubject)));
  }

  const provenance = yield* db.agentMemoryProvenance.findFirst({
    where: {
      authorMember: { deactivated: false },
      memory: {
        organizationId: scope.organizationId,
        scopeKey: scopeKey(scope),
        supersededAt: null,
        forgottenAt: null,
      },
    },
    orderBy: { observedAt: "desc" },
    select: { authorMember: { select: MEMBER_SUBJECT_SELECT } },
  });

  return pipe(
    Option.fromNullable(provenance),
    Option.flatMapNullable(({ authorMember }) => authorMember),
    Option.map(asSubject),
  );
});

const summarized = (profile: ScopeProfile) =>
  profile.summarizedRevision === profile.factsRevision && profile.summaryKind === "model";

interface FallbackSummaryOptions {
  readonly displayName: string;
  readonly facts: ReadonlyArray<ProfileFact>;
  readonly scopeKind: MemoryScopeKind;
}

const fallbackSummary = ({ displayName, facts, scopeKind }: FallbackSummaryOptions) =>
  pipe(
    facts,
    Array.filter(({ text }) => !containsSecretShape(text)),
    Array.match({
      onEmpty: () => "",
      onNonEmpty: (memories) =>
        profileFallbackSummary({
          scope: { kind: scopeKind, displayName },
          memories: Array.map(memories, ({ text }) => ({ text })),
        }),
    }),
  );

interface ChooseSummaryOptions {
  readonly displayName: string;
  readonly facts: ReadonlyArray<ProfileFact>;
  readonly generated: Option.Option<GeneratedProfileSummary>;
  readonly scopeKind: MemoryScopeKind;
}

const chooseSummary = Effect.fn("memory.profile.chooseSummary")(function* ({
  displayName,
  facts,
  generated,
  scopeKind,
}: ChooseSummaryOptions) {
  const accepted = yield* pipe(
    generated,
    Option.map((result) => ({
      ...result,
      summary: clip(result.summary.trim(), PROFILE_SUMMARY_CHAR_CAP),
    })),
    Option.filter(({ summary }) => summary.length > 0),
    Option.match({
      onNone: () => Effect.succeedNone,
      onSome: (result) =>
        containsSecretShape(result.summary)
          ? Effect.logWarning("Rejected a memory profile summary that carried a secret shape", {
              scopeKind,
            }).pipe(Effect.as(Option.none<GeneratedProfileSummary>()))
          : Effect.succeedSome(result),
    }),
  );

  return Option.match(accepted, {
    onNone: (): WrittenSummary => ({
      model: null,
      summary: fallbackSummary({ displayName, facts, scopeKind }),
      summaryKind: "fallback",
    }),
    onSome: ({ model, summary }): WrittenSummary => ({ model, summary, summaryKind: "model" }),
  });
});

export interface RefreshScopeProfileOptions {
  readonly scope: MemoryScope;
}

export const refreshScopeProfile = Effect.fn("memory.profile.refresh")(function* ({
  scope,
}: RefreshScopeProfileOptions) {
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;

  const startedAt = yield* Clock.currentTimeMillis;
  const found = yield* agentMemory.profile.get({ scopes: [scope] }).pipe(Effect.map(Array.head));

  if (Option.isNone(found) || summarized(found.value)) return;
  if (!(yield* scopeAccessible(scope))) return;

  const { displayName, factsRevision, summary: previousSummary } = found.value;
  const rows = yield* agentMemory.profile.listForSummary({ limit: PROFILE_MEMORY_LIMIT, scope });
  const facts = withinPayloadBudget(Array.map(rows, toFact));
  const outcome = yield* pipe(
    facts,
    Array.match({
      onEmpty: () => Effect.succeedNone,
      onNonEmpty: (present) =>
        generateProfileSummary({
          displayName,
          memoriesByKind: groupByKind(present),
          previousSummary: previousSummary.length > 0 ? previousSummary : null,
          scope,
        }).pipe(Effect.map(Option.some)),
    }),
  );
  const written = yield* chooseSummary({
    displayName,
    facts,
    generated: Option.flatMap(outcome, ({ generated }) => generated),
    scopeKind: scope.kind,
  });

  if (containsSecretShape(written.summary)) {
    return yield* Effect.logWarning("Kept the previous memory profile after a secret shape", {
      scopeKind: scope.kind,
    });
  }

  const applied = yield* agentMemory.profile.put({
    factsRevision,
    model: written.model,
    promptVersion: PROFILE_PROMPT_VERSION,
    scope,
    summary: written.summary,
    summaryKind: written.summaryKind,
  });

  if (!applied) return;

  const finishedAt = yield* Clock.currentTimeMillis;
  const subject = yield* profileSubject(scope);

  yield* pipe(
    subject,
    Option.match({
      onNone: () => Effect.void,
      onSome: (memorySubject) =>
        analytics.forSubject(memorySubject).capture("agent_memory_profile_refreshed", {
          ...scopeTargets(scope),
          ...routingProperties(outcome),
          $insert_id: `memory-profile-${scopeKey(scope)}-${factsRevision}-${written.summaryKind}`,
          duration_ms: finishedAt - startedAt,
          fact_count: facts.length,
          facts_revision: factsRevision,
          model_id: written.model ?? undefined,
          prompt_version: PROFILE_PROMPT_VERSION,
          scope_kind: scope.kind,
          summarized_revision: factsRevision,
          summary_kind: written.summaryKind,
          summary_length: written.summary.length,
        }),
    }),
  );
});
