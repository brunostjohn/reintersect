import type { JSONContent } from "@tiptap/core";
import type { AppLogEvent } from "$lib/components/circleChat/apps/types";
import type { ChatRow } from "$lib/components/circleChat/types";
import type { ActorIdentity } from "$lib/identity/types";
import { Array, Option } from "effect";

export interface ActivitySourceMessage {
  readonly id: string;
  readonly identity: ActorIdentity;
  readonly name: string;
  readonly at: number;
  readonly content: JSONContent;
  readonly memoKey: string;
}

export const sourceMessagesOfRows = (rows: ReadonlyArray<ChatRow>) =>
  Array.filterMap(rows, (row) =>
    row.kind === "message"
      ? Option.some<ActivitySourceMessage>({
          id: row.messageId,
          identity: row.author.identity,
          name: row.author.name,
          at: row.createdAt,
          content: row.content ?? row.sourceContent,
          memoKey: `${row.messageId}:${row.updatedAt}`,
        })
      : Option.none(),
  );

export const sourceMessageOfAppEvent = (event: AppLogEvent): ActivitySourceMessage => ({
  id: event.key,
  identity: event.identity,
  name: event.name,
  at: event.createdAt,
  content: event.content,
  memoKey: event.memoKey,
});
