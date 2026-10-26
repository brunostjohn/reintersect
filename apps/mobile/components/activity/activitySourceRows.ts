import type { ActorIdentity } from "@/components/chat/model/actorIdentityTypes";
import type { ChatRow } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";

export interface ActivitySourceLine {
  readonly id: string;
  readonly identity: ActorIdentity;
  readonly name: string;
  readonly at: number;
  readonly text: string;
}

const callText = (title: string | null) =>
  title ? m.activity_source_call_titled({ title }) : m.activity_source_call();

const sourceLineOfRow = (row: ChatRow): Option.Option<ActivitySourceLine> =>
  Match.value(row).pipe(
    Match.when({ kind: "message" }, (message) =>
      Option.some<ActivitySourceLine>({
        id: message.messageId,
        identity: message.author.identity,
        name: message.author.name,
        at: message.createdAt,
        text: message.plainText,
      }),
    ),
    Match.when({ kind: "call" }, ({ call, createdAt }) =>
      Option.some<ActivitySourceLine>({
        id: call.callId,
        identity: call.startedBy.identity,
        name: call.startedBy.name,
        at: createdAt,
        text: callText(call.title),
      }),
    ),
    Match.when({ kind: "system", event: { kind: "call" } }, ({ author, createdAt, event }) =>
      Option.some<ActivitySourceLine>({
        id: event.callId,
        identity: author.identity,
        name: author.name,
        at: createdAt,
        text: m.activity_source_call(),
      }),
    ),
    Match.orElse(() => Option.none()),
  );

export const sourceLinesOfRows = (rows: ReadonlyArray<ChatRow>) =>
  pipe(
    Array.filterMap(rows, sourceLineOfRow),
    Array.dedupeWith((first, second) => first.id === second.id),
  );
