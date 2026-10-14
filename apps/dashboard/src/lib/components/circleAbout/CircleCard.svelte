<script module lang="ts">
  export const CIRCLE_CARD_CTA_CLASS =
    "flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-brand-600 px-3 text-[13px] font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:bg-brand-600/60 disabled:text-white/80";
</script>

<script lang="ts">
  import type {
    CircleCardAction,
    CircleCardCircle,
    CircleMember,
    CircleMemberCount,
  } from "./types";
  import Globe from "@lucide/svelte/icons/globe";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import LogIn from "@lucide/svelte/icons/log-in";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { Skeleton } from "@reintersect/ui";
  import { circleAboutPath } from "$lib/components/circleChat/pane/paneUrls";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import CircleIntentPrefetch from "$lib/prefetches/CircleIntentPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import CircleBannerStrip from "./CircleBannerStrip.svelte";
  import { CIRCLE_NAME_LINK_CLASS } from "./circleCard";

  interface Props {
    circle: CircleCardCircle | undefined;
    faces: ReadonlyArray<CircleMember>;
    memberCount: CircleMemberCount | undefined;
    action: CircleCardAction | undefined;
    joinPending?: boolean;
    onjoin: () => void;
    onnavigate?: () => void;
    onopenabout?: (event: MouseEvent) => void;
  }

  const {
    circle,
    faces,
    memberCount,
    action,
    joinPending = false,
    onjoin,
    onnavigate,
    onopenabout,
  }: Props = $props();

  const intent = usePrefetchIntent();
</script>

{#if circle && intent.active}
  <CircleIntentPrefetch slug={circle.slug} teamId={circle.id} />
{/if}

{#if circle}
  <div
    class="flex select-none flex-col overflow-hidden rounded-[inherit]"
    data-circle-card-body={circle.id}
  >
    {#if circle.image}
      <CircleBannerStrip image={circle.image} sizes="296px" />
    {/if}

    <div class="flex flex-col gap-3 p-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <span
          class="flex size-9 shrink-0 items-center justify-center text-[28px] leading-none"
          aria-hidden="true"
        >
          {circle.emoji}
        </span>
        <div class="min-w-0 flex-1">
          <a
            href={circleAboutPath(circle.slug)}
            class="line-clamp-2 break-words rounded-sm text-[15px] font-semibold leading-5 text-foreground outline-none {CIRCLE_NAME_LINK_CLASS}"
            onclick={onopenabout}
            {@attach intent.attach}
          >
            {circle.name}
          </a>
          <p
            class="mt-0.5 flex h-4 items-center gap-1 text-xs leading-4 text-muted-foreground"
            data-circle-card-visibility={circle.visibility}
          >
            {#if circle.visibility === "private"}
              <LockKeyhole class="size-3 shrink-0" aria-hidden="true" />
              {m.circles_visibility_private()}
            {:else}
              <Globe class="size-3 shrink-0" aria-hidden="true" />
              {m.circles_visibility_public()}
            {/if}
          </p>
        </div>
      </div>

      {#if circle.description}
        <p
          class="line-clamp-3 whitespace-pre-line break-words text-[13px] leading-5 text-muted-foreground"
          data-circle-card-description=""
        >
          {circle.description}
        </p>
      {/if}

      <div class="flex h-5 min-w-0 items-center justify-between gap-2">
        {#if memberCount}
          <span class="min-w-0 truncate text-xs tabular-nums text-muted-foreground">
            {memberCount.capped
              ? m.circle_about_members_capped({ count: memberCount.count })
              : m.circle_about_members({ count: memberCount.count })}
          </span>
        {:else}
          <Skeleton class="h-3 w-16" aria-hidden="true" />
        {/if}
        {#if faces.length > 0}
          <FaceStack {faces} key={(member) => member.id} size="sm">
            {#snippet face(person)}
              <RowAvatar
                memberId={person.memberId}
                user={person.user}
                sizes="20px"
                class="size-full"
              />
            {/snippet}
          </FaceStack>
        {/if}
      </div>

      {#if action === "open"}
        <a
          href={circlePath({ teamSlug: circle.slug })}
          class={CIRCLE_CARD_CTA_CLASS}
          data-circle-card-action="open"
          onclick={onnavigate}
          {@attach intent.attach}
        >
          <MessagesSquare class="size-3.5" aria-hidden="true" />
          {m.common_actions_open()}
        </a>
      {:else if action === "join"}
        <button
          type="button"
          class={CIRCLE_CARD_CTA_CLASS}
          disabled={joinPending}
          data-circle-card-action="join"
          onclick={onjoin}
        >
          <LogIn class="size-3.5" aria-hidden="true" />
          {m.circle_about_join()}
        </button>
      {:else}
        <Skeleton class="h-8 w-full rounded-md" aria-hidden="true" />
      {/if}
    </div>
  </div>
{:else}
  <div class="flex flex-col gap-3 p-3" aria-busy="true" data-circle-card-skeleton="">
    <span class="sr-only">{m.common_status_loading()}</span>
    <div class="flex items-center gap-2.5" aria-hidden="true">
      <span class="flex size-9 shrink-0 items-center justify-center">
        <Skeleton class="size-7 rounded-md" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex h-5 items-center"><Skeleton class="h-3.5 w-28" /></div>
        <div class="mt-0.5 flex h-4 items-center"><Skeleton class="h-3 w-14" /></div>
      </div>
    </div>
    <div class="flex h-5 items-center justify-between" aria-hidden="true">
      <Skeleton class="h-3 w-20" />
      <Skeleton class="h-5 w-12 rounded-full" />
    </div>
    <Skeleton class="h-8 w-full rounded-md" aria-hidden="true" />
  </div>
{/if}
