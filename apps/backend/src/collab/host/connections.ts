import type { Connection } from "@hocuspocus/server";
import type { StoryGate } from "@reintersect/effect/schema";
import type { CollabHostContext } from "#collab/host/hocuspocus";
import { Array, Effect, HashMap, Option, pipe, Ref } from "effect";

export interface CollabConnectionEntry {
  readonly connection: Connection<CollabHostContext>;
  readonly memberId: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export class CollabConnections extends Effect.Service<CollabConnections>()(
  "@reintersect/backend/collab/CollabConnections",
  {
    effect: Effect.gen(function* () {
      const rooms = yield* Ref.make(HashMap.empty<string, ReadonlyArray<CollabConnectionEntry>>());

      const add = Effect.fn("collab.connections.add")((entry: CollabConnectionEntry) =>
        Ref.update(rooms, (all) =>
          HashMap.modifyAt(all, entry.connection.document.name, (current) =>
            pipe(
              Option.getOrElse(current, Array.empty<CollabConnectionEntry>),
              Array.filter(({ connection }) => connection !== entry.connection),
              Array.append(entry),
              Option.some,
            ),
          ),
        ),
      );

      const remove = Effect.fn("collab.connections.remove")(
        (connection: Connection<CollabHostContext>) =>
          Ref.update(rooms, (all) =>
            HashMap.modifyAt(all, connection.document.name, (current) =>
              Option.flatMap(current, (entries) =>
                Array.match(
                  Array.filter(entries, (entry) => entry.connection !== connection),
                  { onEmpty: Option.none, onNonEmpty: Option.some },
                ),
              ),
            ),
          ),
      );

      const list = Effect.fn("collab.connections.list")((room: string) =>
        Ref.get(rooms).pipe(
          Effect.map((all) =>
            Option.getOrElse(HashMap.get(all, room), Array.empty<CollabConnectionEntry>),
          ),
        ),
      );

      const byMember = Effect.fn("collab.connections.byMember")((memberId: string) =>
        Ref.get(rooms).pipe(
          Effect.map((all) =>
            pipe(
              Array.fromIterable(HashMap.values(all)),
              Array.flatten,
              Array.filter((entry) => entry.memberId === memberId),
            ),
          ),
        ),
      );

      const allEntries = Ref.get(rooms).pipe(
        Effect.map((current) => Array.flatten(Array.fromIterable(HashMap.values(current)))),
        Effect.withSpan("collab.connections.allEntries"),
      );

      return { add, remove, list, byMember, allEntries };
    }),
  },
) {}
