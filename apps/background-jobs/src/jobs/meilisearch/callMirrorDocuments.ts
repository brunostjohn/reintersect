import type { ConnectCallMirrorPerson, Prisma } from "@reintersect/database";
import type { CallsIndexDocument } from "@reintersect/effect/types";
import { externalDisplayName } from "@reintersect/effect/calls";
import { callMirrorDocumentId } from "@reintersect/effect/types";
import { Array, Effect, Match, pipe, String } from "effect";
import { callLeadText, callStartedAtMs } from "./callDocuments";
import { callDocumentBase, callDocumentTitle } from "./callTranscriptDocuments";

export const CALL_MIRROR_DOCUMENT_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  title: true,
  startedAt: true,
  createdAt: true,
  people: true,
  summary: true,
  team: { select: { slug: true } },
  post: { select: { id: true, title: true, aiGeneratedTitle: true } },
} as const satisfies Prisma.ConnectCallMirrorSelect;

export type CallMirrorDocumentRow = Prisma.ConnectCallMirrorGetPayload<{
  select: typeof CALL_MIRROR_DOCUMENT_SELECT;
}>;

const personName = (person: ConnectCallMirrorPerson) =>
  Match.value(person).pipe(
    Match.when({ kind: "external" }, ({ name, workspaceName }) =>
      externalDisplayName({ name: name.trim(), workspaceName }),
    ),
    Match.orElse(({ name }) => name.trim()),
  );

const joinedNames = (people: ReadonlyArray<ConnectCallMirrorPerson>) =>
  pipe(
    people,
    Array.filter(({ joined, name }) => joined && String.isNonEmpty(name.trim())),
    Array.map(personName),
    Array.dedupe,
  );

const callMirrorDocument = (mirror: CallMirrorDocumentRow, title: string): CallsIndexDocument => ({
  id: callMirrorDocumentId(mirror.id),
  ...callDocumentBase(mirror, title),
  kind: "call",
  text: callLeadText({ summary: mirror.summary, title, people: joinedNames(mirror.people) }),
  createdAt: callStartedAtMs(mirror),
  speakerName: null,
  speakerProbable: false,
  speakerMemberId: null,
  summaryKind: null,
  segmentSeq: null,
  startMs: null,
  messageId: null,
});

export const buildCallMirrorDocument = Effect.fn("meilisearch.buildCallMirrorDocument")(function* (
  mirror: CallMirrorDocumentRow,
) {
  const title = yield* callDocumentTitle(mirror);

  return callMirrorDocument(mirror, title);
});
