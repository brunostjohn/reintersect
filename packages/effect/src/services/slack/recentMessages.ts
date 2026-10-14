import type { WebClient } from "@slack/web-api";
import type { SlackChannelOptions } from "./types";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { call } from "./calls";

export const SLACK_RECENT_MESSAGES_LIMIT = 15;

export interface SlackRecentMessagesOptions extends SlackChannelOptions {
  readonly threadTs: Option.Option<string>;
  readonly since: Date;
}

export interface SlackRecentMessage {
  readonly ts: string;
  readonly threadTs: Option.Option<string>;
  readonly blockIds: ReadonlyArray<string>;
}

export interface SlackRecentMessages {
  readonly messages: ReadonlyArray<SlackRecentMessage>;
  readonly hasMore: boolean;
}

const RecentMessagesResponse = Schema.Struct({
  messages: Schema.optional(
    Schema.NullOr(
      Schema.Array(
        Schema.Struct({
          ts: Schema.String,
          thread_ts: Schema.optional(Schema.NullOr(Schema.String)),
          blocks: Schema.optional(
            Schema.NullOr(
              Schema.Array(
                Schema.Struct({ block_id: Schema.optional(Schema.NullOr(Schema.String)) }),
              ),
            ),
          ),
        }),
      ),
    ),
  ),
  has_more: Schema.optional(Schema.NullOr(Schema.Boolean)),
});

const toRecentMessages = ({
  messages,
  has_more,
}: typeof RecentMessagesResponse.Type): SlackRecentMessages => ({
  messages: Array.map(messages ?? [], ({ ts, thread_ts, blocks }) => ({
    ts,
    threadTs: Option.fromNullable(thread_ts),
    blockIds: Array.filterMap(blocks ?? [], ({ block_id }) => Option.fromNullable(block_id)),
  })),
  hasMore: has_more ?? false,
});

const slackTs = (at: Date) => (at.getTime() / 1000).toFixed(6);

export const makeRecentMessages =
  (client: WebClient) =>
  ({ token, channelId, threadTs, since }: SlackRecentMessagesOptions) =>
    call({
      operation: "conversationsHistory",
      schema: RecentMessagesResponse,
      run: () => {
        const window = {
          token: Redacted.value(token),
          channel: channelId,
          oldest: slackTs(since),
          inclusive: true,
          limit: SLACK_RECENT_MESSAGES_LIMIT,
        };

        return Option.match(threadTs, {
          onNone: () => client.conversations.history(window),
          onSome: (ts) => client.conversations.replies({ ...window, ts }),
        });
      },
    }).pipe(Effect.map(toRecentMessages));
