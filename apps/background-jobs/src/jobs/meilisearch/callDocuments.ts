import type { CallsIndexDocument } from "@reintersect/effect/types";
import type { CallTranscriptRow } from "./callTranscriptDocuments";
import { CallSummarySchema } from "@reintersect/calls";
import { callDocumentId } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Schema, String } from "effect";
import { readableCallChat } from "#calls/chatText";
import { safeMessageText } from "./agentMessageText";
import { buildCallSummaryDocuments } from "./callSummaryDocuments";
import {
  buildCallChatDocuments,
  buildCallTurnDocuments,
  callDocumentBase,
  callDocumentTitle,
  loadSummarisedTranscript,
} from "./callTranscriptDocuments";

const CallSummaryLead = Schema.Struct({
  headline: CallSummarySchema.fields.headline,
  overview: CallSummarySchema.fields.overview,
});

export const callStartedAtMs = ({
  startedAt,
  createdAt,
}: Pick<CallTranscriptRow, "startedAt" | "createdAt">) => (startedAt ?? createdAt).getTime();

interface CallLeadOptions {
  readonly summary: unknown;
  readonly title: string;
  readonly people?: ReadonlyArray<string>;
}

export const callLeadText = ({ summary, title, people = [] }: CallLeadOptions) =>
  pipe(
    Schema.decodeUnknownOption(CallSummaryLead)(summary),
    Option.match({
      onNone: () => [title],
      onSome: ({ headline, overview }) => [title, headline, overview.text],
    }),
    Array.append(Array.join(people, ", ")),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
    safeMessageText,
  );

interface CallDocumentOptions {
  readonly call: CallTranscriptRow;
  readonly title: string;
}

export const buildCallDocument = ({ call, title }: CallDocumentOptions): CallsIndexDocument => ({
  id: callDocumentId(call.id),
  ...callDocumentBase(call, title),
  kind: "call",
  text: callLeadText({ summary: call.summary, title }),
  createdAt: callStartedAtMs(call),
  speakerName: null,
  speakerMemberId: null,
  summaryKind: null,
  segmentSeq: null,
  startMs: null,
  messageId: null,
});

export const buildCallDocuments = Effect.fn("meilisearch.buildCallDocuments")(function* (
  call: CallTranscriptRow,
) {
  const transcript = yield* loadSummarisedTranscript(call);
  const title = yield* callDocumentTitle(call);
  const readableChat = yield* readableCallChat(call.chatMessages);

  const turns = Option.match(transcript, {
    onNone: () => Array.empty<CallsIndexDocument>(),
    onSome: ({ segments }) => buildCallTurnDocuments({ call, segments, title }),
  });
  const chat = buildCallChatDocuments({ call, chat: readableChat, title });
  const summary = buildCallSummaryDocuments({
    call,
    createdAt: callStartedAtMs(call),
    speakerIds: new Set(
      Option.match(transcript, {
        onNone: () => Array.empty<string>(),
        onSome: ({ segments }) => Array.map(segments, ({ participantId }) => participantId),
      }),
    ),
    title,
  });

  return {
    chat,
    documents: [buildCallDocument({ call, title }), ...turns, ...chat, ...summary],
    turns,
  };
});
