import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { circleConnectionMark } from "$lib/components/connect/circleConnectionMark";
import { useZeroQuery } from "$lib/components/zero";

class MemberCirclesStore {
  #circlesQuery;
  #connectedQuery;
  #connections;
  #current;

  constructor() {
    this.#circlesQuery = useZeroQuery(() => queries.circles.myCircles());
    this.#connectedQuery = useZeroQuery(() => queries.connect.mine());
    this.#connections = $derived(
      new Map(
        Array.filterMap(this.#connectedQuery.current ?? [], ({ id, connectPeer }) =>
          Option.fromNullable(connectPeer).pipe(
            Option.map((peer) => [id, connectIdentity(peer)] as const),
          ),
        ),
      ),
    );
    this.#current = $derived(
      this.#circlesQuery.current
        .flatMap(({ team }) => {
          if (!team) return [];

          const connection = this.#connections.get(team.id);
          const peer = connection?.counterpart;

          return [
            {
              emoji: team.emoji,
              name: peer?.displayName ?? team.name,
              slug: team.slug,
              visibility: team.visibility,
              external: team.external,
              peer,
              connection: circleConnectionMark({ connection, external: team.external }),
            },
          ];
        })
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    );
  }

  get current() {
    return this.#current;
  }
}

export const useMemberCircles = () => new MemberCirclesStore();
