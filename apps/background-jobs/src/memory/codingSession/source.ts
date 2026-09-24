import type { MemoryRepositoryCandidate } from "#memory/repositoryScopes";
import type {
  MemoryConversationOwner,
  MemoryEntryPlacement,
  RenderedMemoryEntry,
} from "#memory/types";
import type { MemoryCodingSession, MemoryCodingSessionEvent } from "./types";
import { AgentMemory, scrubSecretShapes } from "@reintersect/agent-memory";
import { neutralizeSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { totalChars } from "#memory/conversationSource";
import { observedOnFor } from "#memory/observedOn";
import { buildMemoryScopeInputs } from "#memory/scopes";
import { assembleMemorySource } from "#memory/sourceMessages";
import { MEMORY_EVIDENCE_PART_MAX_CHARS } from "#memory/toolEvidenceText";
import { clip, PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

const SEQ_SORT_WIDTH = 9;

export const EVIDENCE_LABEL = "[evidence] command output from this coding session";

const EVIDENCE_HEAD_CHARS = 400;
const EVIDENCE_TRUNCATION_MARKER = "[truncated]";

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

export const renderCodingSessionEvidence = (text: string) => {
  const labelled = text.startsWith("[") ? text : `${EVIDENCE_LABEL}\n${text}`;

  if (labelled.length <= MEMORY_EVIDENCE_PART_MAX_CHARS) return labelled;

  const tailChars =
    MEMORY_EVIDENCE_PART_MAX_CHARS - EVIDENCE_HEAD_CHARS - EVIDENCE_TRUNCATION_MARKER.length - 2;

  return `${labelled.slice(0, EVIDENCE_HEAD_CHARS)}\n${EVIDENCE_TRUNCATION_MARKER}\n${labelled.slice(labelled.length - tailChars)}`;
};

interface CodingSessionEntryTextOptions {
  readonly placement: MemoryEntryPlacement;
  readonly role: MemoryCodingSessionEvent["role"];
  readonly text: string;
}

const codingSessionEntryText = ({ placement, role, text }: CodingSessionEntryTextOptions) => {
  if (placement === "prior") return clip(text, PRIOR_MESSAGE_MAX_CHARS);

  return role === "evidence" ? renderCodingSessionEvidence(text) : text;
};

interface CodingSessionEntryOptions {
  readonly event: MemoryCodingSessionEvent;
  readonly placement: MemoryEntryPlacement;
  readonly repositoryHandle: string | null;
  readonly session: MemoryCodingSession;
  readonly timeZone: string | undefined;
}

const codingSessionEntry = ({
  event,
  placement,
  repositoryHandle,
  session,
  timeZone,
}: CodingSessionEntryOptions) => {
  const view = {
    role: event.role === "evidence" ? ("tool" as const) : event.role,
    authorMemberId: event.role === "person" ? session.memberId : null,
    servingRequestOfMemberId: event.role === "person" ? null : session.memberId,
    context: event.role === "evidence" && repositoryHandle === null,
    evidenceFor:
      event.role === "evidence" && repositoryHandle !== null ? ("repository" as const) : null,
    repositoryHandle: event.role === "evidence" ? repositoryHandle : null,
  };

  return pipe(
    safeText(event.text),
    Option.liftPredicate((text) => text.length > 0),
    Option.map(
      (text): RenderedMemoryEntry => ({
        ...view,
        placement,
        eventId: event.id,
        sortPath: String(event.seq).padStart(SEQ_SORT_WIDTH, "0"),
        observedOn: observedOnFor(event.observedAt, timeZone),
        text: codingSessionEntryText({ placement, role: event.role, text }),
        identity: {
          kind: "codingSession",
          codingSessionId: session.id,
          eventId: event.id,
          authorMemberId: view.authorMemberId,
        },
      }),
    ),
  );
};

const codingSessionCandidates = (session: MemoryCodingSession) =>
  pipe(
    Option.fromNullable(session.repositoryId),
    Option.map(
      (repositoryId): MemoryRepositoryCandidate => ({
        repositoryId,
        label: session.repositoryFullName ?? repositoryId,
        defaultBranch: session.branch,
        origin: "named",
      }),
    ),
    Option.toArray,
  );

export interface CodingSessionMemorySourceOptions {
  readonly currentDate: string;
  readonly events: ReadonlyArray<MemoryCodingSessionEvent>;
  readonly priorEvents: ReadonlyArray<MemoryCodingSessionEvent>;
  readonly session: MemoryCodingSession;
}

export const buildCodingSessionMemorySource = Effect.fn("memory.codingSessionSource")(function* ({
  currentDate,
  events,
  priorEvents,
  session,
}: CodingSessionMemorySourceOptions) {
  const agentMemory = yield* AgentMemory;

  const owner: MemoryConversationOwner = {
    memberId: session.memberId,
    orgId: session.organizationId,
    userId: session.member.userId,
  };
  const repositoryCandidates = codingSessionCandidates(session);
  const allowed = yield* agentMemory.access
    .allowedScopesForMember({
      repositories: Array.map(repositoryCandidates, ({ repositoryId }) => ({
        repositoryId,
        repositoryFullName: session.repositoryFullName,
      })),
      subject: owner,
    })
    .pipe(Effect.map(Array.filter((scope) => scope.kind !== "circle")));
  const scopeInputs = yield* buildMemoryScopeInputs({
    allowed,
    authorMemberIds: [],
    owner,
    personalExtraction: false,
    primaryCircleIds: [],
    repositoryCandidates,
  });
  const repositoryHandle = pipe(
    Option.fromNullable(session.repositoryId),
    Option.flatMap((repositoryId) => HashMap.get(scopeInputs.handleByRepositoryId, repositoryId)),
    Option.getOrNull,
  );
  const timeZone = session.member.timeZone ?? undefined;
  const entryOf = (placement: MemoryEntryPlacement) => (event: MemoryCodingSessionEvent) =>
    codingSessionEntry({ event, placement, repositoryHandle, session, timeZone });
  const window = capMemoryWindow({
    budgetChars: MEMORY_WINDOW_MAX_CHARS,
    entries: Array.getSomes(Array.map(events, entryOf("new"))),
  });
  const evidence = Array.filter(window.entries, ({ evidenceFor }) => evidenceFor === "repository");
  const seqByEventId = HashMap.fromIterable(Array.map(events, ({ id, seq }) => [id, seq] as const));
  const source = yield* assembleMemorySource({
    currentDate,
    entries: window.entries,
    evidence: Array.empty<RenderedMemoryEntry>(),
    owner,
    personalExtraction: false,
    priorEntries: Array.getSomes(Array.map(priorEvents, entryOf("prior"))),
    scopeInputs,
    sourceKind: "coding_session",
  });

  return {
    advanceToSeq: pipe(
      window.truncated
        ? Option.flatMap(Array.last(window.entries), ({ eventId }) =>
            HashMap.get(seqByEventId, eventId),
          )
        : Option.map(Array.last(events), ({ seq }) => seq),
      Option.getOrElse(() => session.extractedThroughSeq),
    ),
    evidenceChars: totalChars(evidence),
    evidenceParts: evidence.length,
    owner,
    repositoryCount: scopeInputs.repositories.length,
    source,
    truncated: window.truncated,
  };
});
