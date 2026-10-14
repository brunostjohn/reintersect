<script module lang="ts">
  const MENU_BUTTON_CLASS =
    "relative z-10 flex size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-9";
</script>

<script lang="ts">
  import type { LinkItem } from "./linksModel";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import LinkBrandIcon from "./LinkBrandIcon.svelte";
  import LinkShares from "./LinkShares.svelte";
  import { captureLinkOpened } from "./linkActions";
  import { useLinksListMenu } from "./linksMenu.svelte";

  interface Props {
    item: LinkItem;
    teamSlug: string;
    hrefFor: (postId: string) => string;
    showSharer?: boolean;
    showPlace?: boolean;
    expanded: boolean;
    ontoggle: (id: string) => void;
  }

  const {
    item,
    teamSlug,
    hrefFor,
    showSharer = true,
    showPlace = true,
    expanded,
    ontoggle,
  }: Props = $props();

  const interaction = useChatInteraction();
  const menu = useLinksListMenu();

  const id = $derived(item.id);
  const sharesId = $derived(`link-shares-${item.id}`);
  const place = $derived(showPlace && item.place?.kind === "conversation" ? item.place : null);
  const placePostId = $derived(place?.postId);
  const repeated = $derived(item.shares.length > 1);
  const menuShown = $derived(menu.isOpenFor(id));

  $effect(() => menu.register(id, () => item));
</script>

{#snippet sharedBy()}
  {#if showSharer}
    <span class="flex min-w-0 items-center gap-1.5">
      <ActorAvatar
        identity={item.sharedBy.identity}
        sizes="16px"
        class="size-4 shrink-0 rounded-full"
      />
      <span class="min-w-0 truncate">{item.sharedBy.name}</span>
    </span>
    <span aria-hidden="true">·</span>
  {/if}
  <Timestamp
    size="xs"
    time={item.sharedAt}
    format="compact"
    live={false}
    class="shrink-0 text-xs tabular-nums sm:text-xs"
  />
{/snippet}

<div
  class="@container/link-row relative rounded-lg px-2 py-2 transition-colors hover:bg-muted/40 has-[[data-link-open]:focus-visible]:bg-muted/40"
  data-link-row={id}
>
  <div class="flex items-center gap-3">
    <LinkBrandIcon brand={item.brand} favicon={item.favicon} />

    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex h-5 min-w-0 items-center gap-2">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          title={item.url}
          class="min-w-0 truncate text-[13px] font-medium leading-5 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          data-link-open=""
          onclick={() => captureLinkOpened(interaction.teamId)}
        >
          <!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->
          {item.title}<span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
        </a>
        <span class="min-w-0 max-w-[45%] shrink-0 truncate text-xs leading-4 text-muted-foreground">
          {item.site}
        </span>
      </div>

      {#if item.why !== null}
        <p
          class="mt-0.5 line-clamp-1 text-pretty text-xs leading-4 text-muted-foreground @max-[30rem]/link-row:line-clamp-2"
          data-link-why=""
        >
          <MachineText wrap class="inline">{item.why}</MachineText>
        </p>
      {/if}

      <div
        class={cn(
          "mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-4 text-muted-foreground",
          place === null && !repeated && "@[30rem]/link-row:hidden",
        )}
        data-link-meta=""
      >
        <span class="flex min-w-0 items-center gap-1.5 @[30rem]/link-row:hidden">
          {@render sharedBy()}
        </span>

        {#if place !== null}
          <span aria-hidden="true" class="@[30rem]/link-row:hidden">·</span>
          <a
            href={hrefFor(place.postId)}
            data-sveltekit-noscroll
            data-sveltekit-preload-data="off"
            data-sveltekit-keepfocus
            {@attach placePostId === undefined
              ? undefined
              : interaction.paneIntent?.attach({ postId: placePostId })}
            class="relative z-10 min-w-0 rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-link-place=""
          >
            {#if place.title !== null && place.titleSource === "machine"}
              <MachineText wrap class="text-xs leading-4">{place.title}</MachineText>
            {:else if place.title !== null}
              {place.title}
            {:else}
              {m.circle_chat_stream_action_open_conversation()}
            {/if}
          </a>
        {/if}

        {#if repeated}
          <span aria-hidden="true" class={cn(place === null && "@[30rem]/link-row:hidden")}>·</span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded ? sharesId : undefined}
            class="relative z-10 flex shrink-0 items-center gap-0.5 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:py-2"
            data-link-shares-toggle=""
            onclick={() => ontoggle(id)}
          >
            {m.circle_chat_views_files_link_shared_times({ count: item.shares.length })}
            <ChevronDown
              class={cn(
                "size-3.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
        {/if}
      </div>
    </div>

    <span
      class="hidden shrink-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground @[30rem]/link-row:flex"
      data-link-shared-by=""
    >
      {@render sharedBy()}
    </span>

    <DropdownContextMenu.Button>
      {#snippet child({ props: triggerProps })}
        <button
          {...mergeProps({ onclick: () => menu.openFrom(id) }, triggerProps)}
          type="button"
          aria-label={m.circle_chat_views_files_link_actions()}
          class={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            MENU_BUTTON_CLASS,
            menuShown && "bg-muted text-foreground",
          )}
          data-link-row-menu=""
        >
          <Ellipsis class="size-4" aria-hidden="true" />
        </button>
      {/snippet}
    </DropdownContextMenu.Button>
  </div>

  {#if expanded}
    <LinkShares id={sharesId} shares={item.shares} {teamSlug} {hrefFor} />
  {/if}
</div>
