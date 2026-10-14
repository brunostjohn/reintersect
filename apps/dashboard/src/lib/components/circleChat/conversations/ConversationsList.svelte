<script module lang="ts">
  const CONVERSATION_ROW_SIZE = 60;

  const PHONE_CONVERSATION_ROW_SIZE = 98;

  const RESTING_RUNWAY_PX = 800;

  const SKELETON_TITLE_WIDTHS = ["w-56", "w-40", "w-64", "w-44", "w-52", "w-36"] as const;

  const TOP_FADE =
    "[mask-image:linear-gradient(to_bottom,transparent,black_12px),linear-gradient(black,black)] [mask-position:0_0,100%_0] [mask-repeat:no-repeat] [mask-size:100%_100%,16px_100%]";
</script>

<script lang="ts">
  import type { CircleChatConversationRow } from "@reintersect/zero";
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import type { ConversationsFilters } from "./conversationsFilters";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { cn, IsPhone, Skeleton, SkeletonContext } from "@reintersect/ui";
  import {
    CONVERSATIONS_PAGE_SIZE,
    getCircleChatConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { conversationCard } from "$lib/components/circleChat/cardRows";
  import { CHAT_SCROLLER_CLASS } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import { pendingLineDeadline } from "$lib/components/circleChat/linePending";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { ExpiryClock } from "$lib/presence/customStatus.svelte";
  import ConversationListMenu from "./ConversationListMenu.svelte";
  import ConversationRow from "./ConversationRow.svelte";
  import ConversationsEmpty from "./ConversationsEmpty.svelte";
  import { conversationsEmptyKind, conversationsQueryArgs } from "./conversationsFilters";

  interface Props {
    teamId: string;
    teamSlug: string;
    filters: ConversationsFilters;
    since: number;
    readAt: number | null;
    selectedId: string | undefined;
    knownNonEmpty: boolean;
    now?: number;
    hrefFor: (postId: string) => string;
    onopen: (postId: string) => void;
    onclearfilters: () => void;
  }

  const {
    teamId,
    teamSlug,
    filters,
    since,
    readAt,
    selectedId,
    knownNonEmpty,
    now,
    hrefFor,
    onopen,
    onclearfilters,
  }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();
  provideFacehashDetail("light");

  const itemSize = untrack(() => isPhone.current)
    ? PHONE_CONVERSATION_ROW_SIZE
    : CONVERSATION_ROW_SIZE;

  let scrollElement = $state<HTMLDivElement | null>(null);
  let retryEpoch = $state(0);
  let list =
    $state.raw<
      ZeroVirtualListController<
        CircleChatConversationRow,
        Pick<CircleChatConversationRow, "id" | "lastMessageAt">
      >
    >();

  const lineClock = new ExpiryClock(() => Array.map(list?.loadedRows ?? [], pendingLineDeadline));
  const args = $derived(conversationsQueryArgs({ teamId, filters, since }));
  const context = $derived({ viewerId: auth.memberId, teamSlug, now: now ?? lineClock.now });
  const emptyKind = $derived(conversationsEmptyKind(filters));

  const cards = new WeakMap<
    CircleChatConversationRow,
    {
      readonly context: typeof context;
      readonly readAt: number | null;
      readonly card: ConversationCard;
    }
  >();

  const cardFor = (row: CircleChatConversationRow) => {
    const current = context;
    const cached = cards.get(row);

    if (cached?.context === current && cached.readAt === readAt) return cached.card;

    const card = {
      ...conversationCard(row, current),
      unread: readAt !== null && row.lastMessageAt > readAt,
    };

    cards.set(row, { context: current, readAt, card });

    return card;
  };
</script>

<div class="relative h-full w-full min-w-0 overflow-hidden">
  <div
    bind:this={scrollElement}
    class={cn(CHAT_SCROLLER_CLASS, "bottom-0", TOP_FADE)}
    data-conversations-scroll=""
  >
    <ConversationListMenu {teamId} {teamSlug}>
      {#snippet children(menuProps)}
        <div {...menuProps} class="mx-auto w-full max-w-3xl pb-6 pt-2">
          <ZeroVirtualList
            bind:controller={list}
            getScrollElement={() => scrollElement}
            listContextParams={{ ...args, retryEpoch }}
            getSingleQuery={({ id }) => ({
              query: queries.circleChat.conversation({ teamId, postId: id }),
              options: { ttl: "1m" },
            })}
            toStartRow={({ id, lastMessageAt }) => ({ id, lastMessageAt })}
            getPageQuery={({ limit, start, dir, inclusive }) => ({
              query: getCircleChatConversationsPageQuery({ ...args, dir, limit, start, inclusive }),
              options: { ttl: "1m" },
            })}
            getRowKey={({ id }) => id}
            pageSize={CONVERSATIONS_PAGE_SIZE}
            {itemSize}
            overscan={Math.ceil(RESTING_RUNWAY_PX / itemSize)}
          >
            {#snippet children(row)}
              {@const card = cardFor(row)}

              <ConversationRow
                {card}
                href={hrefFor(row.id)}
                hasDecision={row.post?.currentDecisionId != null}
                selected={row.id === selectedId}
                {onopen}
              />
            {/snippet}

            {#snippet listSkeleton()}
              {#if knownNonEmpty}
                <SkeletonContext group="circle-conversations-skeleton" timeToShowMs={300}>
                  <div class="@container/conversation-row flex flex-col px-3" aria-hidden="true">
                    {#each SKELETON_TITLE_WIDTHS as titleWidth (titleWidth)}
                      <div
                        class="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] grid-rows-[auto_auto] items-center gap-x-3 gap-y-1 py-2.5 pl-3 pr-1 @[30rem]/conversation-row:gap-y-1.5"
                      >
                        <span class="col-start-1 row-start-1 flex h-5 items-center">
                          <Skeleton class="size-3.5 rounded-full" />
                        </span>
                        <span class="col-[2/3] row-start-1 flex h-5 items-center">
                          <Skeleton class="h-3.5 {titleWidth} max-w-full" />
                        </span>
                        <Skeleton
                          class="col-[3/4] row-start-1 h-4 w-20 justify-self-end rounded-sm"
                        />
                        <Skeleton class="col-[2/3] row-start-2 h-3 w-3/5" />
                        <Skeleton class="col-[3/4] row-start-2 h-3 w-12 justify-self-end" />
                        <span
                          class="col-[4/5] row-[1/-1] -ml-1.5 size-7 max-md:size-9 [@media(pointer:coarse)]:size-9"
                        ></span>
                      </div>
                    {/each}
                  </div>
                </SkeletonContext>
              {/if}
            {/snippet}

            {#snippet edgeIndicator()}
              <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
            {/snippet}

            {#snippet empty()}
              <ConversationsEmpty kind={emptyKind} {onclearfilters} />
            {/snippet}

            {#snippet error(_error)}
              <ConversationsEmpty kind="error" onretry={() => (retryEpoch += 1)} />
            {/snippet}
          </ZeroVirtualList>
        </div>
      {/snippet}
    </ConversationListMenu>
  </div>
</div>
