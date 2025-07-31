import { reactiveQueryArgs, type SessionStore } from "$lib/hooks";
import { Novu, type InboxNotification, type NotificationFilter } from "@novu/js";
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

export type InfiniteNotifications = InfiniteData<{
  notifications: InboxNotification[];
  hasMore: boolean;
  filter: NotificationFilter;
}>;

export const createNovuQuery = (novuOptions: () => NovuQueryOptions) =>
  createInfiniteQuery<
    {
      notifications: InboxNotification[];
      hasMore: boolean;
      filter: NotificationFilter;
    },
    Error,
    InfiniteNotifications,
    readonly (string | undefined)[],
    number
  >(
    reactiveQueryArgs(() => ({
      queryKey: ["novu", novuOptions().session.user?.id, novuOptions().session.member?.id],
      queryFn: async ({ pageParam }) => {
        const { data, error } = (await novuOptions().novu?.notifications.list({
          limit: 30,
          useCache: false,
          archived: false,
          offset: pageParam,
        })) ?? { data: undefined, error: undefined };

        if (error) {
          throw error;
        }

        if (!data) {
          throw new Error("No data");
        }

        const fixedData = data.notifications.map(
          ({
            id,
            subject,
            body,
            to,
            isRead,
            isSeen,
            isArchived,
            isSnoozed,
            snoozedUntil,
            deliveredAt,
            createdAt,
            readAt,
            firstSeenAt,
            archivedAt,
            avatar,
            primaryAction,
            secondaryAction,
            channelType,
            tags,
            redirect,
            data,
            workflow,
          }) =>
            ({
              id,
              subject,
              body,
              to,
              isRead,
              isSeen,
              isArchived,
              isSnoozed,
              snoozedUntil,
              deliveredAt,
              createdAt,
              readAt,
              firstSeenAt,
              archivedAt,
              avatar,
              primaryAction,
              secondaryAction,
              channelType,
              tags,
              redirect,
              data,
              workflow,
            }) satisfies InboxNotification
        );

        return {
          ...data,
          notifications: fixedData,
        };
      },

      initialPageParam: 0,
      disabled: !novuOptions().session.member?.id || !novuOptions().novu,
      getNextPageParam: (lastPage, pages) =>
        lastPage.notifications?.length === 30 ? pages.length * 30 : undefined,
    }))
  );
