import type { JSONContent } from "@tiptap/core";
import type { AppLogEvent } from "$lib/components/circleChat/apps/types";
import type { ChatRow } from "$lib/components/circleChat/types";
import type { ActorIdentity } from "$lib/identity/types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";

export type ActivitySourceOrigin =
  | { readonly kind: "dm"; readonly personId: string; readonly messageId: string }
  | { readonly kind: "dmCall"; readonly personId: string; readonly callId: string }
  | { readonly kind: "circleChat"; readonly teamId: string; readonly messageId: string }
  | { readonly kind: "call"; readonly callId: string };

export interface ActivitySourceMessage {
  readonly id: string;
  readonly identity: ActorIdentity;
  readonly name: string;
  readonly at: number;
  readonly content: JSONContent;
  readonly memoKey: string;
}

const textContent = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const sourceMessageOfRow = (row: ChatRow): Option.Option<ActivitySourceMessage> =>
  Match.value(row).pipe(
    Match.when({ kind: "message" }, (message) =>
      Option.some<ActivitySourceMessage>({
        id: message.messageId,
        identity: message.author.identity,
        name: message.author.name,
        at: message.createdAt,
        content: message.content ?? message.sourceContent,
        memoKey: `${message.messageId}:${message.updatedAt}`,
      }),
    ),
    Match.when({ kind: "call" }, ({ call, createdAt }) =>
      Option.some<ActivitySourceMessage>({
        id: call.callId,
        identity: call.startedBy.identity,
        name: call.startedBy.name,
        at: createdAt,
        content: textContent(
          call.title
            ? m.activity_source_call_titled({ title: call.title })
            : m.activity_source_call(),
        ),
        memoKey: `${call.callId}:${call.title ?? ""}`,
      }),
    ),
    Match.when({ kind: "system", event: { kind: "call" } }, ({ author, createdAt, event }) =>
      Option.some<ActivitySourceMessage>({
        id: event.callId,
        identity: author.identity,
        name: author.name,
        at: createdAt,
        content: textContent(m.activity_source_call()),
        memoKey: event.callId,
      }),
    ),
    Match.orElse(() => Option.none()),
  );

export const sourceMessagesOfRows = (rows: ReadonlyArray<ChatRow>) =>
  pipe(
    Array.filterMap(rows, sourceMessageOfRow),
    Array.dedupeWith((first, second) => first.id === second.id),
  );

export const sourceMessageOfAppEvent = (event: AppLogEvent): ActivitySourceMessage => ({
  id: event.key,
  identity: event.identity,
  name: event.name,
  at: event.createdAt,
  content: event.content,
  memoKey: event.memoKey,
});
