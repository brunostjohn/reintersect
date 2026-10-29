import type { ConversationType } from "@reintersect/database/browser";
import { m } from "@reintersect/copy/messages";
import {
  agentConversationPath,
  formatAgentMessagePermalinkHash,
  formatMessagePermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Match, Option, pipe, Schema } from "effect";
import { actorData } from "./actorData";

type ActorRow = Parameters<typeof actorData>[0];

interface CitedDmMessageRow {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly content: unknown;
  readonly createdAt: number;
  readonly editedAt: number | null;
  readonly fromMember?: NonNullable<ActorRow["member"]> | null;
}

interface CitedAgentMessageRow {
  readonly id: string;
  readonly conversationId: string;
  readonly transcriptSummary?: unknown;
  readonly createdAt: number;
  readonly conversation?: { readonly conversationType: ConversationType } | null;
}

export interface DmCitationOptions {
  readonly message: CitedDmMessageRow;
  readonly readerMemberId: string | undefined;
}

const AgentAnswerSummarySchema = Schema.Struct({
  lastText: Schema.optional(Schema.NullOr(Schema.String)),
  outcome: Schema.optional(Schema.NullOr(Schema.Struct({ sentence: Schema.String }))),
});

const agentName = Match.type<ConversationType>().pipe(
  Match.when("reintersect", () => m.common_labels_reintersect()),
  Match.when("claudeCode", () => "Claude Code"), // i18n-ignore: product name
  Match.when("codex", () => "Codex"), // i18n-ignore: product name
  Match.exhaustive,
);

export const dmMessageCitation = ({ message, readerMemberId }: DmCitationOptions) => ({
  message: {
    authorId: message.fromMemberId,
    author: message.fromMember
      ? actorData({ id: message.fromMemberId, kind: "member", member: message.fromMember })
      : undefined,
    content: message.content,
    createdAt: message.createdAt,
    editedAt: message.editedAt,
  },
  href: Option.getOrUndefined(
    Option.map(Option.fromNullable(readerMemberId), (reader) => {
      const personId = message.fromMemberId === reader ? message.toMemberId : message.fromMemberId;

      return `${personPath({ personId })}${formatMessagePermalinkHash(message.id)}`;
    }),
  ),
});

export const agentMessageCitation = (answer: CitedAgentMessageRow) => ({
  message: {
    authorId: null,
    author: Option.getOrUndefined(
      Option.map(Option.fromNullable(answer.conversation), ({ conversationType }) => ({
        id: answer.conversationId,
        kind: "agent" as const,
        name: agentName(conversationType),
        imageUrl: undefined,
      })),
    ),
    content: pipe(
      Schema.decodeUnknownOption(AgentAnswerSummarySchema)(answer.transcriptSummary),
      Option.flatMapNullable(({ lastText, outcome }) => outcome?.sentence ?? lastText),
      Option.filter((text) => text.trim().length > 0),
      Option.map(textDocument),
      Option.getOrNull,
    ),
    createdAt: answer.createdAt,
    editedAt: null,
  },
  href: `${agentConversationPath({ conversationId: answer.conversationId })}${formatAgentMessagePermalinkHash(answer.id)}`,
});
