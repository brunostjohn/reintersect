import { reactiveQueryArgs } from "$lib/hooks";
import { Novu, type InboxNotification, type NotificationFilter } from "@novu/js";
import { createInfiniteQuery, type InfiniteData } from "@tanstack/svelte-query";
import type { AuthContext } from "../AuthGuard.svelte";

interface NovuQueryOptions {
  auth: AuthContext;
  novu?: Novu;
  snoozed?: boolean;
  archived?: boolean;
  unread?: boolean;
}

export const novuQueryKey = (
  auth: AuthContext,
  { archived, snoozed, unread }: { archived?: boolean; snoozed?: boolean; unread?: boolean }
) => [
  "novu",
  auth.userId,
  auth.memberId,
  {
    archived: archived ?? false,
    snoozed: snoozed ?? false,
    unread: unread ?? false,
  },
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
    readonly (string | undefined | { archived?: boolean; snoozed?: boolean; unread?: boolean })[],
    number
  >(
    reactiveQueryArgs(() => ({
      queryKey: [
        "novu",
        novuOptions().auth.userId,
        novuOptions().auth.memberId,
        {
          archived: novuOptions().archived,
          snoozed: novuOptions().snoozed,
          unread: novuOptions().unread,
        },
      ],
      queryFn: async ({ pageParam }) => {
        const filter = {
          archived: novuOptions().archived ? true : undefined,
          snoozed: novuOptions().snoozed ? true : undefined,
          read: novuOptions().unread ? false : undefined,
        } satisfies Partial<
          Parameters<
            NonNullable<ReturnType<typeof novuOptions>["novu"]>["notifications"]["list"]
          >[0]
        >;

        const { data, error } = (await novuOptions().novu?.notifications.list({
          ...filter,
          limit: 100,
          useCache: false,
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
            transactionId,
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
              transactionId,
            }) satisfies InboxNotification
        );

        return {
          ...data,
          notifications: fixedData,
        };
      },

      initialPageParam: 0,
      disabled: !novuOptions().auth.memberId || !novuOptions().novu,
      getNextPageParam: (lastPage, pages) =>
        lastPage.notifications?.length === 100 ? pages.length * 100 : undefined,
    }))
  );
