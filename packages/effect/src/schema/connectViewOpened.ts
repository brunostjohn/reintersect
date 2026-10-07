import { Option, Schema } from "effect";

const ConnectViewOpenedIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

const ConnectViewOpenedPostIdSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(256),
);

export const CONNECT_VIEW_OPENED_FROM_PARAM = "from";

export const ConnectViewOpenedFromSchema = Schema.Literal("slack_card", "discord_card");

export type ConnectViewOpenedFrom = Schema.Schema.Type<typeof ConnectViewOpenedFromSchema>;

const openedFrom = Schema.optional(ConnectViewOpenedFromSchema);

export const ConnectViewOpenedSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("circle"), openedFrom }),
  Schema.Struct({
    kind: Schema.Literal("conversation"),
    postId: ConnectViewOpenedPostIdSchema,
    openedFrom,
  }),
  Schema.Struct({
    kind: Schema.Literal("call"),
    postId: ConnectViewOpenedPostIdSchema,
    callId: ConnectViewOpenedIdSchema,
    openedFrom,
  }),
);

export type ConnectViewOpened = Schema.Schema.Type<typeof ConnectViewOpenedSchema>;

export interface ConnectViewOpenedFromUrlOptions {
  readonly url: string;
  readonly from: ConnectViewOpenedFrom;
}

export const withConnectViewOpenedFrom = ({ url, from }: ConnectViewOpenedFromUrlOptions) => {
  const tracked = new URL(url);

  tracked.searchParams.set(CONNECT_VIEW_OPENED_FROM_PARAM, from);

  return tracked.toString();
};

export const connectViewOpenedFrom = (search: URLSearchParams) =>
  Option.getOrUndefined(
    Schema.decodeUnknownOption(ConnectViewOpenedFromSchema)(
      search.get(CONNECT_VIEW_OPENED_FROM_PARAM),
    ),
  );

export const withoutConnectViewOpenedFrom = (url: URL) =>
  Option.map(
    Option.liftPredicate(url, ({ searchParams }) =>
      searchParams.has(CONNECT_VIEW_OPENED_FROM_PARAM),
    ),
    (tracked) => {
      const untracked = new URL(tracked);

      untracked.searchParams.delete(CONNECT_VIEW_OPENED_FROM_PARAM);

      return untracked;
    },
  );
