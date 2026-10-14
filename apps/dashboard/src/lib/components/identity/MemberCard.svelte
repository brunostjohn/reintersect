<script module lang="ts">
  import { Duration, Option } from "effect";

  const LOCAL_TIME_TICK = Duration.seconds(15);
</script>

<script lang="ts">
  import type { MemberCardPerson, MemberProfileView } from "./types";
  import Clock from "@lucide/svelte/icons/clock";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import UserPen from "@lucide/svelte/icons/user-pen";
  import { m } from "@reintersect/copy/messages";
  import { personPath } from "@reintersect/effect/schema";
  import { isViewerTimeZone, useOptionalMentionAdapter } from "@reintersect/tiptap-svelte";
  import { cn, Skeleton, useInterval } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import MemberAvailability from "./MemberAvailability.svelte";
  import MemberProfileHeader from "./MemberProfileHeader.svelte";
  import { formatZonedTime, MEMBER_CARD_FRAME_CLASS } from "./memberCard";
  import { PROFILE_CARD_HREF } from "./memberProfile";

  interface Props {
    memberId: string;
    person: MemberCardPerson | undefined;
    profile?: MemberProfileView | null;
    onnavigate?: () => void;
  }

  const { memberId, person, profile = null, onnavigate }: Props = $props();

  const auth = useAuthContext();
  const mentionAdapter = useOptionalMentionAdapter();
  const dmIntent = usePrefetchIntent();

  const isSelf = $derived(memberId === auth.memberId);
  const timeZone = $derived(person?.timeZone ?? null);
  const showLocalTime = $derived(
    mentionAdapter?.memoryFacts?.enabled === true &&
      !isSelf &&
      timeZone !== null &&
      !isViewerTimeZone(timeZone),
  );

  let now = $state(Date.now());
  const localTime = $derived(
    showLocalTime && timeZone !== null
      ? Option.getOrNull(formatZonedTime({ time: now, timeZone }))
      : null,
  );

  useInterval(() => ({
    time: showLocalTime ? LOCAL_TIME_TICK : Duration.infinity,
    autoStart: true,
    execute: () => {
      now = Date.now();
    },
  }));
</script>

{#if dmIntent.active && !isSelf}
  <PersonPrefetches id={memberId} />
{/if}

{#if person}
  <div class={cn(MEMBER_CARD_FRAME_CLASS, "select-none")} data-member-card-body="">
    <MemberProfileHeader {memberId} {person} {profile}>
      <div class="flex flex-col gap-1.5 text-[13px] leading-5">
        {#if localTime}
          <p
            class="flex min-w-0 items-center gap-2 text-muted-foreground"
            data-member-local-time=""
          >
            <span aria-hidden="true" class="flex size-4 shrink-0 items-center justify-center">
              <Clock class="size-3.5" />
            </span>
            <span class="min-w-0 truncate tabular-nums">
              {m.member_card_local_time({ time: localTime })}
            </span>
          </p>
        {/if}
        <MemberAvailability {memberId} status={person} withStatus={false} />
      </div>

      <a
        href={isSelf ? PROFILE_CARD_HREF : personPath({ personId: memberId })}
        class="flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-brand-600 px-3 text-[13px] font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        data-member-card-message=""
        onclick={onnavigate}
        {@attach dmIntent.attach}
      >
        {#if isSelf}
          <UserPen class="size-3.5" aria-hidden="true" />
          {m.member_card_edit_profile()}
        {:else}
          <MessageCircle class="size-3.5" aria-hidden="true" />
          {m.member_card_message()}
        {/if}
      </a>
    </MemberProfileHeader>
  </div>
{:else}
  <div
    class={cn(MEMBER_CARD_FRAME_CLASS, "flex flex-col gap-3 p-3")}
    aria-busy="true"
    data-member-card-skeleton=""
  >
    <span class="sr-only">{m.common_status_loading()}</span>
    <div class="flex items-center gap-3" aria-hidden="true">
      <Skeleton class="size-12 shrink-0 rounded-full" />
      <div class="min-w-0 flex-1">
        <div class="flex h-5 items-center"><Skeleton class="h-3.5 w-32" /></div>
        <div class="mt-0.5 flex h-4 items-center"><Skeleton class="h-3 w-24" /></div>
      </div>
    </div>
    <div class="flex h-5 items-center gap-2" aria-hidden="true">
      <span class="flex size-4 shrink-0 items-center justify-center">
        <Skeleton class="size-2.5 rounded-full" />
      </span>
      <Skeleton class="h-3 w-16" />
    </div>
    <Skeleton class="h-8 w-full rounded-md" aria-hidden="true" />
  </div>
{/if}
