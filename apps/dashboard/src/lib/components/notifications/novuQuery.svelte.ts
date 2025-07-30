import { reactiveQueryArgs, type SessionStore } from "$lib/hooks";
import { Novu, type ListNotificationsResponse } from "@novu/js";
import { createInfiniteQuery, type InfiniteData } from "@tanstack/svelte-query";

interface NovuQueryOptions {
  session: SessionStore;
  novu?: Novu;
}

export const novuQueryKey = (session: SessionStore) => [
  "novu",
  session.user?.id,
  session.member?.id,
];

export const createNovuQuery = (novuOptions: () => NovuQueryOptions) =>
  createInfiniteQuery<
    ListNotificationsResponse,
    Error,
    InfiniteData<ListNotificationsResponse>,
    readonly (string | undefined)[],
    number
  >(
    reactiveQueryArgs(() => ({
      queryKey: ["novu", novuOptions().session.user?.id, novuOptions().session.member?.id],
      queryFn: async ({ pageParam }) => {
        const { data, error } = (await novuOptions().novu?.notifications.list({
          limit: 30,
          useCache: false,
          offset: pageParam,
        })) ?? { data: undefined, error: undefined };

        if (error) {
          throw error;
        }

        if (!data) {
          throw new Error("No data");
        }

        return data!;
      },

      initialPageParam: 0,
      disabled: !novuOptions().session.member?.id || !novuOptions().novu,
      getNextPageParam: (lastPage, pages) =>
        lastPage.notifications?.length === 30 ? pages.length * 30 : undefined,
    }))
  );
