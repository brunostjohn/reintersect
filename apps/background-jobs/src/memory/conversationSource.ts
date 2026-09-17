import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  RenderedMemoryEntry,
} from "#memory/types";
import type { ConversationPrivacySource } from "#services/conversationPrivacy";
import { AgentMemory } from "@reintersect/agent-memory";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { memoryRepositoryCandidates } from "#memory/repositoryScopes";
import { buildMemoryScopeInputs } from "#memory/scopes";
import { assignMemoryMessageHandles } from "#memory/sourceMessages";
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

const totalChars = (entries: ReadonlyArray<RenderedMemoryEntry>) =>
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
  const scopeInputs = yield* buildMemoryScopeInputs({
    authorMemberIds: pipe(
      entries,
      Array.filterMap(({ authorMemberId }) => Option.fromNullable(authorMemberId)),
      Array.dedupe,
    ),
    conversationId: conversation.id,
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
  const { messageIds, newMessages, priorMessages } = assignMemoryMessageHandles({
    entries: [...priorEntries, ...entries],
    evidence,
    handleByMemberId: scopeInputs.handleByMemberId,
  });
  const groups = yield* agentMemory.findDedupCandidates({
    facts: memoryDedupFacts(entries, scopeInputs.readScopes),
    organizationId: owner.orgId,
  });
  const { existingMemories, memoryIds } = existingMemorySources(groups, {
    circleHandles: HashMap.fromIterable(
      scopeInputs.circleIdentities.map(({ handle, teamId }) => [teamId, handle] as const),
    ),
    memberHandles: scopeInputs.handleByMemberId,
    repositoryHandles: scopeInputs.handleByRepositoryId,
  });
  const source: MemoryExtractionSource = {
    mode: { personalExtraction, sourceKind: "agent_chat" },
    currentDate,
    workspace: scopeInputs.workspace,
    people: scopeInputs.people,
    peopleProfiles: scopeInputs.peopleProfiles,
    circles: scopeInputs.circles,
    repositories: scopeInputs.repositories,
    existingMemories,
    priorMessages,
    newMessages,
    identities: {
      organizationId: owner.orgId,
      members: scopeInputs.memberIdentities,
      circleIds: scopeInputs.circleIdentities,
      repositoryIds: scopeInputs.repositoryIdentities,
      memoryIds,
      messageIds,
    },
  };

  return {
    evidenceChars: totalChars(evidence),
    evidenceParts: evidence.length,
    repositoryCount: scopeInputs.repositories.length,
    scopes: scopeInputs.scopes,
    source,
  };
});
