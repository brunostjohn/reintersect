import type { MemoryScope } from "@reintersect/agent-memory";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  RenderedMemoryEntry,
} from "#memory/types";
import type { ConversationPrivacySource } from "#services/conversationPrivacy";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { loadChatReaders, scopeWithinChatReaders } from "#ai/tools/chatReaders";
import { memoryRepositoryCandidates } from "#memory/repositoryScopes";
import { buildMemoryScopeInputs } from "#memory/scopes";
import { assembleMemorySource } from "#memory/sourceMessages";
import { collectRepositoryToolEvidence } from "#memory/toolEvidence";
import { connectedCircleIds } from "#services/connectedCircles";
import { isPrivateConversation } from "#services/conversationPrivacy";

export interface ConversationMemorySourceOptions {
  readonly conversation: ConversationPrivacySource & {
    readonly id: string;
    readonly purpose: "chat" | "execute";
    readonly sharedWithCircles: ReadonlyArray<{ readonly teamId: string }>;
    readonly initiatedFromPost: { readonly teamId: string } | null;
  };
  readonly currentDate: string;
  readonly entries: ReadonlyArray<RenderedMemoryEntry>;
  readonly events: ReadonlyArray<MemoryConversationEvent>;
  readonly owner: MemoryConversationOwner;
  readonly priorEntries: ReadonlyArray<RenderedMemoryEntry>;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export interface MemoryPersonalExtractionOptions {
  readonly conversation: ConversationMemorySourceOptions["conversation"];
  readonly entries: ReadonlyArray<RenderedMemoryEntry>;
  readonly ownerMemberId: string;
}

export const memoryPersonalExtraction = ({
  conversation,
  entries,
  ownerMemberId,
}: MemoryPersonalExtractionOptions) =>
  conversation.purpose !== "execute" &&
  isPrivateConversation(conversation, ownerMemberId) &&
  Array.every(
    entries,
    ({ authorMemberId }) => authorMemberId === null || authorMemberId === ownerMemberId,
  );

export interface SharedChatWriteScopesOptions {
  readonly allowed: ReadonlyArray<MemoryScope>;
  readonly conversation: ConversationMemorySourceOptions["conversation"];
  readonly owner: MemoryConversationOwner;
}

export const sharedChatWriteScopes = Effect.fn("memory.conversationSource.sharedChatWriteScopes")(
  function* ({ allowed, conversation, owner }: SharedChatWriteScopesOptions) {
    if (isPrivateConversation(conversation, owner.memberId)) {
      return Option.none<ReadonlyArray<MemoryScope>>();
    }

    const chat = yield* loadChatReaders({ conversationId: conversation.id, user: owner });
    const within = yield* Effect.filter(
      Array.filter(allowed, ({ kind }) => kind !== "member" && kind !== "pair"),
      (scope) => scopeWithinChatReaders({ chat, scope }),
    );

    yield* Effect.annotateCurrentSpan({
      "memory.shared_chat.readers": chat.memberIds.length,
      "memory.shared_chat.write_scopes": within.length,
    });

    return Option.some<ReadonlyArray<MemoryScope>>(within);
  },
);

export const totalChars = (entries: ReadonlyArray<RenderedMemoryEntry>) =>
  pipe(
    entries,
    Array.map(({ text }) => text.length),
    Array.reduce(0, (total, chars) => total + chars),
  );

export const buildConversationMemorySource = Effect.fn("memory.conversationSource")(function* ({
  conversation,
  currentDate,
  entries,
  events,
  owner,
  priorEntries,
  sensitiveValues,
}: ConversationMemorySourceOptions) {
  const agentMemory = yield* AgentMemory;

  const connected = yield* connectedCircleIds([
    ...Option.toArray(Option.fromNullable(conversation.initiatedFromPost?.teamId)),
    ...conversation.sharedWithCircles.map(({ teamId }) => teamId),
  ]);
  const connectedCircle = HashSet.size(connected) > 0;
  const personalExtraction =
    !connectedCircle &&
    memoryPersonalExtraction({ conversation, entries, ownerMemberId: owner.memberId });
  const repositoryCandidates = connectedCircle
    ? []
    : yield* memoryRepositoryCandidates({
        conversationId: conversation.id,
        organizationId: owner.orgId,
        text: pipe(
          entries,
          Array.map(({ text }) => text),
          Array.join("\n"),
        ),
      });
  const granted = yield* agentMemory.access.allowedScopesForConversation({
    conversationId: conversation.id,
    extraRepositoryIds: repositoryCandidates.map(({ repositoryId }) => repositoryId),
    subject: owner,
  });
  const offered = connectedCircle
    ? Array.filter(granted, (scope) => scope.kind === "workspace")
    : granted;
  const writable = yield* sharedChatWriteScopes({ allowed: offered, conversation, owner });

  if (Option.exists(writable, Array.isEmptyReadonlyArray)) return Option.none();

  const allowed = Option.getOrElse(writable, () => offered);
  const scopeInputs = yield* buildMemoryScopeInputs({
    allowed,
    authorMemberIds: pipe(
      entries,
      Array.filterMap(({ authorMemberId }) => Option.fromNullable(authorMemberId)),
      Array.dedupe,
    ),
    owner,
    personalExtraction,
    primaryCircleIds: conversation.sharedWithCircles.map(({ teamId }) => teamId),
    repositoryCandidates,
  });
  const evidence = collectRepositoryToolEvidence({
    conversationId: conversation.id,
    events,
    repositoryHandles: scopeInputs.handleByRepositoryId,
    sensitiveValues,
  });
  const source = yield* assembleMemorySource({
    currentDate,
    entries,
    evidence,
    owner,
    personalExtraction,
    priorEntries,
    scopeInputs,
    sourceKind: "agent_chat",
  });

  return Option.some({
    evidenceChars: totalChars(evidence),
    evidenceParts: evidence.length,
    repositoryCount: scopeInputs.repositories.length,
    scopes: scopeInputs.scopes,
    source,
    writableScopeKeys: Option.map(writable, (scopes) => Array.map(scopes, scopeKey)),
  });
});

export type ConversationMemorySource = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof buildConversationMemorySource>>
>;
