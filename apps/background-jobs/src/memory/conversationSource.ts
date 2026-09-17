import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  RenderedMemoryEntry,
} from "#memory/types";
import type { ConversationPrivacySource } from "#services/conversationPrivacy";
import { AgentMemory } from "@reintersect/agent-memory";
import { Array, Effect, Option, pipe } from "effect";
import { memoryRepositoryCandidates } from "#memory/repositoryScopes";
import { buildMemoryScopeInputs } from "#memory/scopes";
import { assembleMemorySource } from "#memory/sourceMessages";
import { collectRepositoryToolEvidence } from "#memory/toolEvidence";
import { isPrivateConversation } from "#services/conversationPrivacy";

export interface ConversationMemorySourceOptions {
  readonly conversation: ConversationPrivacySource & {
    readonly id: string;
    readonly purpose: "chat" | "execute";
    readonly sharedWithCircles: ReadonlyArray<{ readonly teamId: string }>;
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

  const personalExtraction = memoryPersonalExtraction({
    conversation,
    entries,
    ownerMemberId: owner.memberId,
  });
  const repositoryCandidates = yield* memoryRepositoryCandidates({
    conversationId: conversation.id,
    organizationId: owner.orgId,
    text: pipe(
      entries,
      Array.map(({ text }) => text),
      Array.join("\n"),
    ),
  });
  const allowed = yield* agentMemory.access.allowedScopesForConversation({
    conversationId: conversation.id,
    extraRepositoryIds: repositoryCandidates.map(({ repositoryId }) => repositoryId),
    subject: owner,
  });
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

  return {
    evidenceChars: totalChars(evidence),
    evidenceParts: evidence.length,
    repositoryCount: scopeInputs.repositories.length,
    scopes: scopeInputs.scopes,
    source,
  };
});
