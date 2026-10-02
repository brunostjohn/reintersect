import type { ActivitySession } from "@reintersect/database";
import type {
  ConnectorResourceProviderValue,
  WebReferenceTarget,
} from "@reintersect/effect/schema";
import type { AgentCitedUrl, AgentCitedUrlForm } from "#exports/ai/webSearch";
import { PrismaService } from "@reintersect/database";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { classifyReferenceUrl, parseWebReferenceUrl } from "@reintersect/effect/schema";
import { ConnectorResources, WebPages } from "@reintersect/effect/services";
import { appUrl, logAndIgnoreFailure, shareUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { isAllowedAgentHref } from "#ai/markdown/urlPolicy";
import { agentCitedUrls } from "#exports/ai/webSearch";
import { createJob } from "#lib/jobs/index";
import { BIND_AGENT_MESSAGE_REFERENCES_JOB_ID } from "#services/agentReferenceScheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const BIND_AGENT_MESSAGE_REFERENCES_CONCURRENCY = 4;

const CANDIDATE_CONCURRENCY = 2;

const APP_ORIGINS: ReadonlyArray<string> = [appUrl];

const SHARE_ORIGINS: ReadonlyArray<string> = [shareUrl];

const decodePublishedAt = Schema.decodeUnknownOption(Schema.Date);

interface WebCandidate {
  readonly cited: AgentCitedUrl;
  readonly provider: ConnectorResourceProviderValue;
  readonly target: WebReferenceTarget;
}

interface BoundReference {
  readonly externalRef: string;
  readonly form: AgentCitedUrlForm;
  readonly provider: ConnectorResourceProviderValue;
}

const webCandidateOf = (cited: AgentCitedUrl) =>
  pipe(
    Option.liftPredicate(cited.url, (url) => isAllowedAgentHref(url)),
    Option.map((url) =>
      classifyReferenceUrl(url, { extraOrigins: APP_ORIGINS, shareOrigins: SHARE_ORIGINS }),
    ),
    Option.flatMap((classified) =>
      classified._tag === "web" ? Option.some(classified.link) : Option.none(),
    ),
    Option.flatMap((link) =>
      Option.map(
        Option.fromNullable(parseWebReferenceUrl(cited.url)),
        (target): WebCandidate => ({ cited, provider: link.provider, target }),
      ),
    ),
  );

interface BindWebCandidateOptions {
  readonly candidate: WebCandidate;
  readonly now: Date;
  readonly organizationId: string;
  readonly requestedBy: ActivitySession;
}

const bindWebCandidate = Effect.fn("jobs.bindAgentMessageReferences.bind")(function* ({
  candidate: { cited, provider, target },
  now,
  organizationId,
  requestedBy,
}: BindWebCandidateOptions) {
  const webPages = yield* WebPages;
  const resources = yield* ConnectorResources;

  yield* webPages.seed({
    normalizedUrl: target.identifier,
    url: target.url,
    title: cited.title ?? null,
    publishedAt: Option.getOrNull(
      Option.flatMap(Option.fromNullable(cited.publishedDate), decodePublishedAt),
    ),
  });

  return yield* resources
    .resolveExternalReference({ orgId: organizationId, target, requestedBy, trigger: "agent" })
    .pipe(
      Effect.flatMap((resolved) =>
        resources.writeConnectorResourceSnapshot({
          details: resolved.details,
          now,
          organizationId,
          target: resolved.target,
        }),
      ),
      Effect.map(({ externalRef }) =>
        Option.some<BoundReference>({ externalRef, form: cited.form, provider }),
      ),
      Effect.catchTag("ExternalReferenceNotFound", () =>
        Effect.logInfo("Skipped a cited page that is gone", { organizationId }).pipe(
          Effect.as(Option.none<BoundReference>()),
        ),
      ),
    );
});

interface ReplaceOccurrencesOptions {
  readonly assistantMessageId: string;
  readonly authorMemberId: string;
  readonly conversationId: string;
  readonly organizationId: string;
  readonly references: ReadonlyArray<BoundReference>;
}

const replaceOccurrences = Effect.fn("jobs.bindAgentMessageReferences.occurrences")(function* ({
  assistantMessageId,
  authorMemberId,
  conversationId,
  organizationId,
  references,
}: ReplaceOccurrencesOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.referenceOccurrence.deleteMany({
        where: { sourceKind: "agent_message", sourceId: assistantMessageId },
      });
      yield* db.referenceOccurrence.createMany({
        data: Array.map(references, ({ externalRef, form, provider }, position) => ({
          organizationId,
          provider,
          externalRef,
          sourceKind: "agent_message" as const,
          sourceId: assistantMessageId,
          agentConversationId: conversationId,
          authorMemberId,
          form,
          position,
        })),
      });
    }),
  );
});

interface AfterAgentReferencesBoundOptions {
  readonly organizationId: string;
  readonly externalRefs: ReadonlyArray<string>;
}

const afterAgentReferencesBound = Effect.fn("jobs.bindAgentMessageReferences.afterBound")(
  function* ({ externalRefs, organizationId }: AfterAgentReferencesBoundOptions) {
    const searchSync = yield* SearchSyncScheduler;

    yield* Effect.annotateCurrentSpan({ organizationId, references: externalRefs.length });
    yield* Effect.forEach(
      externalRefs,
      (externalRef) =>
        searchSync.scheduleLinkSync({ externalRef, organizationId }).pipe(
          logAndIgnoreFailure({
            label: "Could not schedule the link search sync for an agent reference",
            context: { organizationId },
          }),
        ),
      { discard: true },
    );
  },
);

export const BindAgentMessageReferences = createJob({
  id: BIND_AGENT_MESSAGE_REFERENCES_JOB_ID,
  payload: Schema.Struct({ conversationId: Schema.String, assistantMessageId: Schema.String }),
  concurrency: BIND_AGENT_MESSAGE_REFERENCES_CONCURRENCY,
  run: Effect.fn("jobs.bindAgentMessageReferences")(function* ({
    assistantMessageId,
    conversationId,
  }) {
    const db = yield* PrismaService;

    const stored = Option.fromNullable(
      yield* db.memberAgentConversationAssistantMessage.findFirst({
        where: { id: assistantMessageId, conversationId },
        select: {
          id: true,
          message: true,
          ...assistantTranscriptInclude,
          triggeredBy: { select: { id: true, userId: true } },
          conversation: {
            select: { organizationId: true, member: { select: { id: true, userId: true } } },
          },
        },
      }),
    );

    if (Option.isNone(stored)) {
      yield* Effect.logInfo("Skipped references for an agent message that is gone", {
        assistantMessageId,
        conversationId,
      });

      return;
    }

    const assembled = yield* assembleAssistantMessageRow(stored.value).pipe(
      Effect.map(Option.some),
      Effect.catchTag("AssistantTranscriptIncompleteError", ({ itemIds }) =>
        Effect.logWarning("Skipped references for an agent message with missing item details", {
          assistantMessageId,
          conversationId,
          itemIds,
        }).pipe(Effect.as(Option.none())),
      ),
    );

    if (Option.isNone(assembled)) return;

    const { conversation, triggeredBy } = stored.value;
    const { member, organizationId } = conversation;
    const author = triggeredBy ?? member;
    const now = new Date(yield* Clock.currentTimeMillis);
    const candidates = Array.filterMap(agentCitedUrls(assembled.value.parts), webCandidateOf);

    const bound = yield* Effect.forEach(
      candidates,
      (candidate) =>
        bindWebCandidate({
          candidate,
          now,
          organizationId,
          requestedBy: { memberId: author.id, orgId: organizationId, userId: author.userId },
        }),
      { concurrency: CANDIDATE_CONCURRENCY },
    );
    const references = pipe(
      Array.getSomes(bound),
      Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
    );

    yield* Effect.annotateCurrentSpan({
      assistantMessageId,
      candidates: candidates.length,
      references: references.length,
    });
    yield* replaceOccurrences({
      assistantMessageId,
      authorMemberId: author.id,
      conversationId,
      organizationId,
      references,
    });
    yield* afterAgentReferencesBound({
      organizationId,
      externalRefs: Array.map(references, ({ externalRef }) => externalRef),
    });
  }),
});
