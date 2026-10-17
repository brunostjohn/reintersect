import type { PersonInput } from "@/components/peopleAll/personSignals";
import type { PrefetchJob, PrefetchPriority, Zero } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { Array, Order } from "effect";
import { dmSeedPage } from "@/components/dms/dmChatPreload";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const PEOPLE_PREFETCH_LIMIT = 24;

type LikelyPerson = Pick<PersonInput, "id" | "pinnedBy" | "fromChatMessages" | "toChatMessages">;

const lastDmAt = ({ fromChatMessages, toChatMessages }: LikelyPerson) =>
  Math.max(fromChatMessages?.createdAt ?? 0, toChatMessages?.createdAt ?? 0);

const LIKELY_PERSON_ORDER = Order.combineAll<LikelyPerson>([
  Order.mapInput(Order.boolean, ({ pinnedBy }: LikelyPerson) => pinnedBy == null),
  Order.mapInput(Order.string, ({ pinnedBy }: LikelyPerson) => pinnedBy?.position ?? ""),
  Order.reverse(Order.mapInput(Order.number, lastDmAt)),
]);

export const likelyPeople = <P extends LikelyPerson>(people: ReadonlyArray<P>) =>
  Array.take(Array.sort(people, LIKELY_PERSON_ORDER), PEOPLE_PREFETCH_LIMIT);

interface PersonJobOptions {
  readonly personId: string;
  readonly priority: PrefetchPriority;
}

export const personJob = ({ personId, priority }: PersonJobOptions) =>
  ({
    key: `person:${personId}`,
    priority,
    run: (zero: Zero) => {
      const options = { ttl: PREFETCH_TTL[priority] };

      return [
        zero.preload(queries.people.person({ memberId: personId }), options),
        zero.preload(dmSeedPage(personId), options),
      ];
    },
  }) satisfies PrefetchJob;
