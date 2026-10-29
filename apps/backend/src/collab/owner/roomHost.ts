import type * as Y from "yjs";
import { Document } from "@hocuspocus/server";
import { Context, Duration, Effect, Layer, Option, Schema } from "effect";
import { CollabHost } from "#collab/host/hocuspocus";

const ROOM_RELEASE_TIMEOUT = Duration.seconds(5);

export class StoryRoomOpenError extends Schema.TaggedError<StoryRoomOpenError>()(
  "StoryRoomOpenError",
  { room: Schema.String },
) {}

export interface OpenedRoom {
  readonly doc: Y.Doc;
  readonly release: Effect.Effect<void>;
}

export interface StoryRoomHostShape {
  readonly open: (room: string) => Effect.Effect<OpenedRoom, StoryRoomOpenError>;
  readonly localClients: (room: string) => Effect.Effect<number>;
  readonly closeClients: (room: string) => Effect.Effect<void>;
  readonly closeAllClients: Effect.Effect<void>;
}

export const roomAwarenessOf = (doc: Y.Doc) =>
  Option.map(
    Option.liftPredicate(doc, (each): each is Document => each instanceof Document),
    ({ awareness }) => awareness,
  );

export class StoryRoomHost extends Context.Tag("@reintersect/backend/collab/StoryRoomHost")<
  StoryRoomHost,
  StoryRoomHostShape
>() {}

export const StoryRoomHostLive = Layer.effect(
  StoryRoomHost,
  Effect.gen(function* () {
    const { instance } = yield* CollabHost;

    const open = (room: string) =>
      Effect.tryPromise({
        try: () => instance.openDirectConnection(room),
        catch: () => new StoryRoomOpenError({ room }),
      }).pipe(
        Effect.flatMap((connection) =>
          Option.match(Option.fromNullable(connection.document), {
            onNone: () => Effect.fail(new StoryRoomOpenError({ room })),
            onSome: (doc) =>
              Effect.succeed<OpenedRoom>({
                doc,
                release: Effect.tryPromise(() => connection.disconnect()).pipe(
                  Effect.timeout(ROOM_RELEASE_TIMEOUT),
                  Effect.catchTags({
                    UnknownException: () =>
                      Effect.logWarning("Couldn't release an owner story room", { room }),
                    TimeoutException: () =>
                      Effect.logWarning("Releasing an owner story room timed out", { room }),
                  }),
                ),
              }),
          }),
        ),
      );

    return {
      open,
      localClients: (room: string) =>
        Effect.sync(() =>
          Option.match(Option.fromNullable(instance.documents.get(room)), {
            onNone: () => 0,
            onSome: (document) => document.getConnections().length,
          }),
        ),
      closeClients: (room: string) => Effect.sync(() => instance.closeConnections(room)),
      closeAllClients: Effect.sync(() => instance.closeConnections()),
    };
  }),
);
