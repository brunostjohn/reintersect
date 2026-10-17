import type { EveryoneMember } from "./types";
import { m } from "@reintersect/copy/messages";
import { PEOPLE_EVERYONE_PAGE_SIZE } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { everyonePageQuery } from "./peopleAllPrefetch";

const EVERYONE_SEARCH_DEBOUNCE_MS = 250;

const NO_ROWS: ReadonlyArray<EveryoneMember> = [];

const cappedCount = (length: number) => {
  if (length === 0) return null;
  if (length >= PEOPLE_EVERYONE_PAGE_SIZE) {
    return m.common_counts_capped({ count: PEOPLE_EVERYONE_PAGE_SIZE - 1 });
  }

  return String(length);
};

export const useEveryoneList = (query: string) => {
  const search = useDebouncedValue(
    query.trim().slice(0, SEARCH_TERM_MAX_LENGTH),
    EVERYONE_SEARCH_DEBOUNCE_MS,
  );
  const page = useGrowPagination({
    basePageSize: PEOPLE_EVERYONE_PAGE_SIZE,
    pageSize: PEOPLE_EVERYONE_PAGE_SIZE,
    query: (limit) => everyonePageQuery({ search: search || undefined, limit }),
  });
  const rows = page.rows ?? NO_ROWS;
  const empty = page.details.type === "complete" && rows.length === 0;
  const searching = search.length > 0;

  const retry = () => {
    if (page.details.type === "error") page.details.retry();
  };

  return {
    rows,
    heading: rows.length > 0 || !(searching || empty),
    count: cappedCount(rows.length),
    empty,
    failed: page.details.type === "error" && rows.length === 0,
    growing: page.growing,
    requestMore: page.requestMore,
    retry,
  };
};
