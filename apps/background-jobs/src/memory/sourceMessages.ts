import type {
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPriorMessageSource,
} from "@reintersect/agent-memory";
import type { MemoryScopeInputs } from "#memory/scopes";
import type { MemoryConversationOwner, RenderedMemoryEntry } from "#memory/types";
import { AgentMemory } from "@reintersect/agent-memory";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { withCustomEmojiLegend } from "#memory/customEmojiSource";
import {
  existingMemorySources,
  memoryDedupFacts,
  subjectRoleFactCandidates,
} from "#memory/existingMemories";

const TRANSCRIPT_RANK = 0;
const EVIDENCE_RANK = 1;

export interface MemoryMessageHandlesOptions {
  readonly entries: ReadonlyArray<RenderedMemoryEntry>;
  readonly evidence: ReadonlyArray<RenderedMemoryEntry>;
  readonly handleByMemberId: HashMap.HashMap<string, string>;
}

const chronological = (
  entries: ReadonlyArray<RenderedMemoryEntry>,
  evidence: ReadonlyArray<RenderedMemoryEntry>,
) =>
  pipe(
    [
      ...entries.map((entry) => ({ entry, rank: TRANSCRIPT_RANK })),
      ...evidence.map((entry) => ({ entry, rank: EVIDENCE_RANK })),
    ],
    Array.sortWith(({ entry, rank }) => `${entry.sortPath}:${rank}`, Order.string),
    Array.map(({ entry }) => entry),
  );

export const assignMemoryMessageHandles = ({
  entries,
  evidence,
  handleByMemberId,
}: MemoryMessageHandlesOptions) => {
  const [priors, fresh] = Array.partition(
    chronological(entries, evidence),
    ({ placement }) => placement === "new",
  );
  const handleOf = (memberId: string | null) =>
    Option.getOrNull(
      Option.flatMap(Option.fromNullable(memberId), (id) => HashMap.get(handleByMemberId, id)),
    );

  return {
    messageIds: fresh.map(
      (entry, index): MemoryMessageIdentity => ({ handle: `s${index + 1}`, ...entry.identity }),
    ),
    newMessages: fresh.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: entry.role,
        observedOn: entry.observedOn,
        context: entry.context,
        evidenceFor: entry.evidenceFor,
        repositoryHandle: entry.repositoryHandle,
        text: entry.text,
        servingRequestOf: handleOf(entry.servingRequestOfMemberId),
      }),
    ),
    priorMessages: priors.map(
      (entry, index): MemoryPriorMessageSource => ({
        handle: `p${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: entry.role,
        observedOn: entry.observedOn,
        text: entry.text,
      }),
    ),
  };
};

export interface AssembleMemorySourceOptions {
  readonly currentDate: string;
  readonly entries: ReadonlyArray<RenderedMemoryEntry>;
  readonly evidence: ReadonlyArray<RenderedMemoryEntry>;
  readonly owner: MemoryConversationOwner;
  readonly personalExtraction: boolean;
  readonly priorEntries: ReadonlyArray<RenderedMemoryEntry>;
  readonly scopeInputs: MemoryScopeInputs;
  readonly sourceKind: MemoryExtractionSource["mode"]["sourceKind"];
}

export const assembleMemorySource = Effect.fn("memory.assembleSource")(function* ({
  currentDate,
  entries,
  evidence,
  owner,
  personalExtraction,
  priorEntries,
  scopeInputs,
  sourceKind,
}: AssembleMemorySourceOptions) {
  const agentMemory = yield* AgentMemory;

  const { messageIds, newMessages, priorMessages } = assignMemoryMessageHandles({
    entries: [...priorEntries, ...entries],
    evidence,
    handleByMemberId: scopeInputs.handleByMemberId,
  });
  const [groups, subjectRoleFacts] = yield* Effect.all(
    [
      agentMemory.findDedupCandidates({
        facts: memoryDedupFacts(entries, scopeInputs.readScopes),
        organizationId: owner.orgId,
      }),
      subjectRoleFactCandidates({
        memberIds: Array.map(scopeInputs.memberIdentities, ({ memberId }) => memberId),
        organizationId: owner.orgId,
        scopes: scopeInputs.readScopes,
      }),
    ],
    { concurrency: 2 },
  );
  const { existingMemories, memoryIds } = existingMemorySources(
    groups,
    {
      circleHandles: HashMap.fromIterable(
        scopeInputs.circleIdentities.map(({ handle, teamId }) => [teamId, handle] as const),
      ),
      memberHandles: scopeInputs.handleByMemberId,
      repositoryHandles: scopeInputs.handleByRepositoryId,
    },
    subjectRoleFacts,
  );
  const source: MemoryExtractionSource = {
    mode: { personalExtraction, sourceKind },
    currentDate,
    workspace: scopeInputs.workspace,
    people: scopeInputs.people,
    peopleProfiles: scopeInputs.peopleProfiles,
    members: scopeInputs.members,
    circles: scopeInputs.circles,
    repositories: scopeInputs.repositories,
    existingMemories,
    priorMessages,
    newMessages,
    identities: {
      organizationId: owner.orgId,
      members: [...scopeInputs.memberIdentities, ...scopeInputs.directoryIdentities],
      circleIds: scopeInputs.circleIdentities,
      repositoryIds: scopeInputs.repositoryIdentities,
      memoryIds,
      messageIds,
    },
  };

  return yield* withCustomEmojiLegend(source, { organizationId: owner.orgId });
});
