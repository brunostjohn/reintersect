import type { HomeBriefAgentKind } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, Schema } from "effect";

interface SourceActor {
  readonly memberId?: string | null | undefined;
}

export interface HomeBriefMessageSource {
  readonly id: string;
  readonly createdAt: number;
  readonly content: unknown;
  readonly author?: SourceActor | null | undefined;
}

interface SourceUserMessage {
  readonly authorId: string;
  readonly content: unknown;
  readonly createdAt: number;
}

interface SourceAssistantMessage {
  readonly createdAt: number;
  readonly transcriptSummary?: unknown;
}

interface SourceConversation {
  readonly conversationType: HomeBriefAgentKind;
}

export interface HomeBriefAgentMessageSource {
  readonly id: string;
  readonly conversation?: SourceConversation | null | undefined;
  readonly userMessage?: SourceUserMessage | null | undefined;
  readonly assistantMessage?: SourceAssistantMessage | null | undefined;
}

export type HomeBriefReplyOutcome = "complete" | "failed";

export type HomeBriefSourceRow<
  Message extends HomeBriefMessageSource = HomeBriefMessageSource,
  AgentMessage extends HomeBriefAgentMessageSource = HomeBriefAgentMessageSource,
> =
  | {
      readonly kind: "message";
      readonly id: string;
      readonly at: number;
      readonly authorMemberId: string | null;
      readonly content: unknown;
      readonly row: Message;
    }
  | {
      readonly kind: "userMessage";
      readonly id: string;
      readonly at: number;
      readonly authorMemberId: string;
      readonly content: unknown;
      readonly row: AgentMessage;
    }
  | {
      readonly kind: "agentReply";
      readonly id: string;
      readonly at: number;
      readonly agentKind: HomeBriefAgentKind | null;
      readonly text: string | null;
      readonly outcome: HomeBriefReplyOutcome | null;
      readonly row: AgentMessage;
    };

export interface HomeBriefSourceRowsOptions<
  Message extends HomeBriefMessageSource,
  AgentMessage extends HomeBriefAgentMessageSource,
> {
  readonly messages: ReadonlyArray<Message>;
  readonly agentMessages: ReadonlyArray<AgentMessage>;
}

const ReplySummary = Schema.Struct({
  lastText: Schema.optional(Schema.NullOr(Schema.String)),
  outcome: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ kind: Schema.Literal("complete", "failed"), sentence: Schema.String }),
    ),
  ),
});

const replyOf = (transcriptSummary: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ReplySummary)(transcriptSummary),
    Option.match({
      onNone: () => ({ text: null, outcome: null }),
      onSome: ({ lastText, outcome }) => ({
        text: outcome?.sentence ?? lastText ?? null,
        outcome: outcome?.kind ?? null,
      }),
    }),
  );

const agentRowOf = <
  Message extends HomeBriefMessageSource,
  AgentMessage extends HomeBriefAgentMessageSource,
>(
  row: AgentMessage,
): Option.Option<HomeBriefSourceRow<Message, AgentMessage>> =>
  pipe(
    Option.fromNullable(row.userMessage),
    Option.map(
      ({ authorId, content, createdAt }): HomeBriefSourceRow<Message, AgentMessage> => ({
        kind: "userMessage",
        id: row.id,
        at: createdAt,
        authorMemberId: authorId,
        content,
        row,
      }),
    ),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(row.assistantMessage),
        ({ createdAt, transcriptSummary }): HomeBriefSourceRow<Message, AgentMessage> => ({
          kind: "agentReply",
          id: row.id,
          at: createdAt,
          agentKind: row.conversation?.conversationType ?? null,
          ...replyOf(transcriptSummary),
          row,
        }),
      ),
    ),
  );

export const homeBriefSourceRowsOf = <
  Message extends HomeBriefMessageSource,
  AgentMessage extends HomeBriefAgentMessageSource,
>({
  messages,
  agentMessages,
}: HomeBriefSourceRowsOptions<Message, AgentMessage>) =>
  Array.sort(
    [
      ...Array.map(
        messages,
        (row): HomeBriefSourceRow<Message, AgentMessage> => ({
          kind: "message",
          id: row.id,
          at: row.createdAt,
          authorMemberId: row.author?.memberId ?? null,
          content: row.content,
          row,
        }),
      ),
      ...Array.filterMap(agentMessages, (row) => agentRowOf<Message, AgentMessage>(row)),
    ],
    Order.mapInput(Order.number, ({ at }: HomeBriefSourceRow<Message, AgentMessage>) => at),
  );
