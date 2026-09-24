import type { AgentUIMessage } from "#exports/ai/index";
import type { MemoryMessagePart, MemoryToolPart } from "#memory/toolEvidenceText";
import type { MemoryConversationEvent, RenderedMemoryEntry } from "#memory/types";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import { neutralizeSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { Array, HashMap, Option, pipe } from "effect";
import { partInput, partOutput, renderToolEvidence, stringField } from "#memory/toolEvidenceText";

export const MEMORY_EVIDENCE_MAX_PARTS = 12;
const MEMORY_EVIDENCE_TOTAL_MAX_CHARS = 10_000;

const TOOL_PART_PREFIX = "tool-";

const MEMORY_EVIDENCE_TOOL_NAMES = new Set([
  "AwaitTasks",
  "CheckCommand",
  "CheckPullRequest",
  "CheckTasks",
  "GitDiff",
  "GitStatus",
  "OpenRepository",
  "ReadCommandOutput",
  "RunCode",
  "RunCommand",
  "StartCommand",
  "SubmitDraftPullRequest",
  "SubmitWorkspaceConfigurationPullRequest",
]);

const EVIDENCE_STATES = new Set(["output-available", "output-error"]);

const isEvidencePart = (part: MemoryMessagePart): part is MemoryToolPart =>
  "toolCallId" in part && "state" in part && EVIDENCE_STATES.has(String(part.state));

const toolNameOf = (part: MemoryMessagePart) =>
  pipe(
    Option.liftPredicate(part.type, (type) => type.startsWith(TOOL_PART_PREFIX)),
    Option.map((type) => type.slice(TOOL_PART_PREFIX.length)),
    Option.filter((name) => MEMORY_EVIDENCE_TOOL_NAMES.has(name)),
  );

export interface CollectRepositoryToolEvidenceOptions {
  readonly conversationId: string;
  readonly events: ReadonlyArray<MemoryConversationEvent>;
  readonly repositoryHandles: HashMap.HashMap<string, string>;
  readonly sensitiveValues: ReadonlyArray<string>;
}

interface EvidenceEntryOptions {
  readonly conversationId: string;
  readonly event: MemoryConversationEvent;
  readonly part: MemoryToolPart;
  readonly repositoryHandles: HashMap.HashMap<string, string>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly toolName: string;
}

const evidenceEntry = ({
  conversationId,
  event,
  part,
  repositoryHandles,
  sensitiveValues,
  toolName,
}: EvidenceEntryOptions): Option.Option<RenderedMemoryEntry> => {
  const single = HashMap.size(repositoryHandles) === 1;
  const repositoryHandle = Option.match(stringField(partInput(part), "repositoryId"), {
    onNone: () =>
      single
        ? pipe(HashMap.values(repositoryHandles), Array.fromIterable, Array.head)
        : Option.none<string>(),
    onSome: (repositoryId) => HashMap.get(repositoryHandles, repositoryId),
  });

  if (Option.isNone(repositoryHandle)) return Option.none();

  const text = neutralizeSystemMetadataSentinel(
    scrubSecretShapes(redactSecrets(renderToolEvidence(part, toolName), sensitiveValues)),
  ).trim();

  if (text.length === 0) return Option.none();

  const codingCommandId = pipe(
    stringField(partOutput(part), "commandId"),
    Option.orElse(() => stringField(partInput(part), "commandId")),
  );

  return Option.some({
    placement: "new",
    eventId: event.id,
    sortPath: event.sortPath,
    role: "tool",
    authorMemberId: null,
    servingRequestOfMemberId: event.assistantMessage?.triggeredById ?? null,
    observedOn: (event.assistantMessage?.createdAt ?? new Date(0)).toISOString(),
    context: false,
    evidenceFor: "repository",
    repositoryHandle: repositoryHandle.value,
    text,
    identity: Option.match(codingCommandId, {
      onNone: () => ({
        kind: "agentConversation" as const,
        conversationId,
        messageId: null,
        eventId: event.id,
        authorMemberId: null,
      }),
      onSome: (commandId) => ({
        kind: "codingCommand" as const,
        conversationId,
        codingCommandId: commandId,
        authorMemberId: null,
      }),
    }),
  });
};

export const collectRepositoryToolEvidence = ({
  conversationId,
  events,
  repositoryHandles,
  sensitiveValues,
}: CollectRepositoryToolEvidenceOptions) => {
  if (HashMap.isEmpty(repositoryHandles)) return Array.empty<RenderedMemoryEntry>();

  const chronological = pipe(
    events,
    Array.flatMap((event) =>
      pipe(
        (event.assistantMessage?.message as AgentUIMessage | null)?.parts ??
          Array.empty<MemoryMessagePart>(),
        Array.filter(isEvidencePart),
        Array.filterMap((part) =>
          pipe(
            toolNameOf(part),
            Option.flatMap((toolName) =>
              evidenceEntry({
                conversationId,
                event,
                part,
                repositoryHandles,
                sensitiveValues,
                toolName,
              }),
            ),
          ),
        ),
      ),
    ),
  );
  const selected = pipe(
    Array.reverse(chronological),
    Array.reduce({ kept: Array.empty<RenderedMemoryEntry>(), chars: 0 }, (accumulated, entry) =>
      accumulated.kept.length >= MEMORY_EVIDENCE_MAX_PARTS ||
      accumulated.chars + entry.text.length > MEMORY_EVIDENCE_TOTAL_MAX_CHARS
        ? accumulated
        : { kept: [...accumulated.kept, entry], chars: accumulated.chars + entry.text.length },
    ),
  );

  return Array.reverse(selected.kept);
};
