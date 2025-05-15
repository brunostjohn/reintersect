<script lang="ts">
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import MessageGroup from "./MessageGroup.svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const messages = eden
    .message(reactiveQueryArgs(() => ({ toMemberId: id })))
    .get.createInfiniteQuery(
      reactiveQueryArgs(() => ({ limit: 40 })),
      { getNextPageParam: (lastPage) => lastPage?.nextCursor }
    );

  const groupedMessages = $derived.by(() => {
    if (!$messages.data) return { pageParams: [], pages: [] };
    const { pages, pageParams } = $messages.data;

    return {
      pageParams,
      pages: pages.map((page) => {
        if (!page?.messages) return [];

        return page.messages.reduce(
          (groupedPage, message) => {
            const messageTime = new Date(message.createdAt).getTime();
            const lastGroup = groupedPage[groupedPage.length - 1];

            if (
              lastGroup &&
              message.fromMemberId === lastGroup.fromUserId &&
              messageTime -
                new Date(lastGroup.contents[lastGroup.contents.length - 1].time).getTime() <=
                10000
            ) {
              lastGroup.contents.push({ message: message.content, time: message.createdAt });
              return groupedPage;
            }

            groupedPage.push({
              fromUserId: message.fromMemberId,
              fromUser: message.fromMember,
              contents: [{ message: message.content, time: message.createdAt }],
              globalTime: message.createdAt,
            });

            return groupedPage;
          },
          [] as Array<{
            fromUserId: string;
            fromUser: (typeof page.messages)[number]["fromMember"];
            globalTime: Date;
            contents: { message: unknown; time: Date }[];
          }>
        );
      }),
    };
  });
</script>

{#if groupedMessages.pages.length > 0}
  <div class="flex min-h-full flex-col justify-end">
    {#each groupedMessages.pages as page}
      {#each page as group}
        <MessageGroup {...group} />
      {/each}
    {/each}
  </div>
{/if}
