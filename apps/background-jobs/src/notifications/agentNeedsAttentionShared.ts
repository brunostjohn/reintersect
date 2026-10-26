import { PrismaService } from "@reintersect/database";
import { integrationProviderFromSlug } from "@reintersect/effect/schema";
import { Composio, composioWorkspaceUserId } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { needsAttentionSharedSignals } from "#activity/signals/agents";
import { createNotification } from "#lib/notifications/index";
import {
  AGENT_ATTENTION_BODY_LENGTH_LIMIT,
  AGENT_ATTENTION_TAGS,
  describePendingTool,
  filterAlreadyNotified,
  loadParticipantCandidates,
  loadPendingAttention,
  readMutedMemberIds,
  readViewingMemberIds,
} from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";

const CONNECTION_LOOKUP_CONCURRENCY = 4;

interface CredentialedCandidatesOptions {
  readonly candidates: ReadonlyArray<string>;
  readonly toolkitSlug: string;
  readonly orgId: string;
}

const hasActiveToolkit = (
  items: ReadonlyArray<{ status: string; toolkit: { slug: string } }>,
  slugLower: string,
) =>
  items.some((item) => item.status === "ACTIVE" && item.toolkit.slug.toLowerCase() === slugLower);

const readComposioCredentialedMemberIds = Effect.fn(
  "AgentNeedsAttentionSharedNotification.readComposioCredentialedMemberIds",
)(function* ({ candidates, toolkitSlug, orgId }: CredentialedCandidatesOptions) {
  const composio = yield* Composio;

  const slugLower = toolkitSlug.toLowerCase();
  const workspace = yield* composio.connectedAccounts.list({
    userIds: [composioWorkspaceUserId(orgId)],
  });

  if (hasActiveToolkit(workspace.items, slugLower)) return candidates;

  const perMember = yield* Effect.forEach(
    candidates,
    (memberId) =>
      composio.connectedAccounts
        .list({ userIds: [memberId] })
        .pipe(
          Effect.map(({ items }) =>
            hasActiveToolkit(items, slugLower) ? Option.some(memberId) : Option.none<string>(),
          ),
        ),
    { concurrency: CONNECTION_LOOKUP_CONCURRENCY },
  );

  return Array.getSomes(perMember);
});

const credentialedCandidates = Effect.fn(
  "AgentNeedsAttentionSharedNotification.credentialedCandidates",
)(function* ({ candidates, toolkitSlug, orgId }: CredentialedCandidatesOptions) {
  if (candidates.length === 0) return candidates;

  const firstParty = integrationProviderFromSlug(toolkitSlug);

  if (Option.isSome(firstParty)) {
    const db = yield* PrismaService;

    const connections = yield* db.integrationConnection.findMany({
      where: {
        provider: firstParty.value,
        memberId: { in: [...candidates] },
        refreshFailedAt: null,
      },
      select: { memberId: true },
    });

    return Array.map(connections, ({ memberId }) => memberId);
  }

  return yield* readComposioCredentialedMemberIds({ candidates, toolkitSlug, orgId }).pipe(
    Effect.catchAll((cause) =>
      Effect.logWarning(
        "Failed to resolve connected toolkits for shared agent attention; notifying every participant",
        { cause, toolkitSlug },
      ).pipe(Effect.as(candidates)),
    ),
  );
});

export const AgentNeedsAttentionSharedNotification = createNotification({
  id: "agent-needs-attention-shared",
  activity: needsAttentionSharedSignals,
  payload: Schema.Struct({
    conversationId: Schema.String,
    streamId: Schema.optional(Schema.String),
    runEventId: Schema.optional(Schema.String),
  }),
  membersToNotify: Effect.fn("AgentNeedsAttentionSharedNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const pending = yield* loadPendingAttention(conversationId);
    if (Option.isNone(pending)) return [];

    const { part } = pending.value;
    if (part.type === "tool-createConnection" && "connectorId" in part.input) return [];

    const candidates = yield* loadParticipantCandidates(conversationId, pending.value.memberId);
    if (candidates.length === 0) return [];

    const recipients =
      part.type === "tool-createConnection" && "toolkitSlug" in part.input
        ? yield* credentialedCandidates({
            candidates,
            toolkitSlug: part.input.toolkitSlug,
            orgId: pending.value.organizationId,
          })
        : candidates;

    const viewing = yield* readViewingMemberIds(conversationId);
    const muted = yield* readMutedMemberIds(conversationId, recipients);
    const eligible = Array.filter(
      recipients,
      (memberId) => !(viewing.has(memberId) || muted.has(memberId)),
    );

    return yield* filterAlreadyNotified({
      conversationId,
      notificationType: "agent-needs-attention-shared",
      memberIds: eligible,
    });
  }),
  create: Effect.fn("AgentNeedsAttentionSharedNotification.create")(function* ({ conversationId }) {
    const pending = yield* loadPendingAttention(conversationId);

    if (Option.isNone(pending)) return undefined;

    const db = yield* PrismaService;

    const turnStarter = yield* db.member
      .findFirst({
        where: { id: pending.value.memberId },
        select: { user: { select: { firstName: true } } },
      })
      .pipe(Effect.map(Option.fromNullable));

    const possessive = Option.match(turnStarter, {
      onNone: () => "A teammate's",
      onSome: ({ user }) => (user.firstName ? `${user.firstName}'s` : "A teammate's"),
    });

    const { reason, subject, body } = yield* describePendingTool(pending.value.part, possessive);

    return {
      tags: AGENT_ATTENTION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject,
      body: body.replace(/\s+/g, " ").trim().slice(0, AGENT_ATTENTION_BODY_LENGTH_LIMIT),
      data: {
        conversationId,
        conversationTitle: pending.value.title,
        reason,
        workflow: "agent-needs-attention-shared",
        tags: AGENT_ATTENTION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
