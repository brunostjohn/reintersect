import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type { EveryoneMember, EveryoneStartRow } from "./types";
import {
  getInitialPeopleEveryoneQuery,
  getPeopleEveryonePageQuery,
  queries,
} from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Debounced } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";
import { cappedCount } from "$lib/components/ui/settings/parts/list/listCounts";
import { useZeroQuery } from "$lib/components/zero";

const EVERYONE_TTL = "5m";
const EVERYONE_SEARCH_DEBOUNCE_MS = 250;

export const useEveryoneList = (search: () => string) => {
  const auth = useAuthContext();
  const term = new Debounced(
    () => search().trim().slice(0, SEARCH_TERM_MAX_LENGTH),
    EVERYONE_SEARCH_DEBOUNCE_MS,
  );
  const searchArg = () => term.current || undefined;
  const firstPage = useZeroQuery(
    () => getInitialPeopleEveryoneQuery(searchArg()),
    () => ({ ttl: EVERYONE_TTL }),
  );

  let retryEpoch = $state(0);

  const getPageQuery: GetPageQuery<EveryoneMember, EveryoneStartRow> = ({ limit, start, dir }) => ({
    query: getPeopleEveryonePageQuery({ search: searchArg(), dir, limit, start }),
    options: { ttl: EVERYONE_TTL },
  });

  const getSingleQuery: GetSingleQuery<EveryoneMember> = ({ id }) => ({
    query: queries.people.everyoneRow({ search: searchArg(), id }),
    options: { ttl: EVERYONE_TTL },
  });

  return {
    get searching() {
      return searchArg() !== undefined;
    },
    get count() {
      return cappedCount(firstPage.current?.length);
    },
    get hasRows() {
      return (firstPage.current?.length ?? 0) > 0;
    },
    get empty() {
      return firstPage.notFound;
    },
    get listContextParams() {
      return { memberId: auth.memberId, search: searchArg(), retryEpoch };
    },
    getPageQuery,
    getSingleQuery,
    toStartRow: ({ id, sortName }: EveryoneStartRow): EveryoneStartRow => ({ id, sortName }),
    getRowKey: ({ id }: EveryoneStartRow) => id,
    retry: () => {
      retryEpoch += 1;
      firstPage.refetch();
    },
  };
};
