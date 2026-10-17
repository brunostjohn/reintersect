import { Array, Option } from "effect";

interface StreamLookupSource {
  readonly message?:
    | {
        readonly postId: string | null;
        readonly proactive?: { readonly relatedPostId: string | null } | undefined;
      }
    | undefined;
}

export type StreamLookupEntries = ReadonlyArray<StreamLookupSource>;

export const streamConversationIds = (entries: StreamLookupEntries) =>
  Array.dedupe(Array.filterMap(entries, ({ message }) => Option.fromNullable(message?.postId)));

export const streamRelatedIds = (entries: StreamLookupEntries) =>
  Array.dedupe(
    Array.filterMap(entries, ({ message }) =>
      Option.fromNullable(message?.proactive?.relatedPostId),
    ),
  );
