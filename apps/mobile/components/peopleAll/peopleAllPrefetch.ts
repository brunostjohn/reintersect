import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import type { PeopleAllItem } from "./types";
import { getPeopleEveryonePageQuery, PEOPLE_EVERYONE_PAGE_SIZE, queries } from "@reintersect/zero";
import { dmPrefetchJob } from "@/components/circleChat/circleChatPrefetchJobs";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

interface EveryonePageOptions {
  readonly search: string | undefined;
  readonly limit: number;
}

export const everyonePageQuery = ({ search, limit }: EveryonePageOptions) =>
  getPeopleEveryonePageQuery({ search, dir: "forward", limit, start: null });

export const peopleAllPrefetchJob = (priority: PrefetchPriority = "intent"): PrefetchJob => ({
  key: "people-all",
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return [
      zero.preload(
        everyonePageQuery({ search: undefined, limit: PEOPLE_EVERYONE_PAGE_SIZE }),
        options,
      ),
      zero.preload(queries.dmExtras.myPairStates({}), options),
      zero.preload(queries.dmExtras.myPromises({}), options),
      zero.preload(queries.dmExtras.promisesToMe({}), options),
      zero.preload(queries.customEmoji.workspace({}), options),
    ];
  },
});

export const peopleAllItemPrefetchJob = (item: PeopleAllItem, selecting: boolean) =>
  item.kind === "person" && !selecting
    ? dmPrefetchJob(item.entry.signal.personId, "visible")
    : null;
