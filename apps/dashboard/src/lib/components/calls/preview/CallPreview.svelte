<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallMediaChoice, CallMeta } from "$lib/components/calls/types";
  import type { DoorwayMedia, DoorwayPerson } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import Link from "@lucide/svelte/icons/link";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { isInJoinWindow } from "$lib/components/calls/callCardState";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import Doorway from "./Doorway.svelte";
  import DoorwayPill from "./DoorwayPill.svelte";
  import { presenceLine, startsLine } from "./doorwayCopy";

  interface Props {
    meta: CallMeta;
    callTitle: string | null;
    people: readonly DoorwayPerson[];
    presentCount: number;
    media: DoorwayMedia;
    scheduledFor: number | null;
    closed: boolean;
    joining: boolean;
    joinFailed?: boolean;
    conversationPath: string;
    now?: () => number;
    onMediaChange: (choice: CallMediaChoice) => void;
    onJoin?: (choice: CallMediaChoice) => void;
    onCopyLink?: () => void;
    aside?: Snippet;
  }

  const {
    meta,
    callTitle,
    people,
    presentCount,
    media,
    scheduledFor,
    closed,
    joining,
    joinFailed = false,
    conversationPath,
    now = Date.now,
    onMediaChange,
    onJoin,
    onCopyLink,
    aside,
  }: Props = $props();

  const callNoun = useCallNoun();

  let nowMs = $state(untrack(() => now()));

  const tooEarly = $derived(!isInJoinWindow(scheduledFor, nowMs));
  const enterable = $derived(!closed && onJoin !== undefined);
  const doorAction = $derived.by(() => {
    if (closed) return "back";
    if (tooEarly) return onCopyLink ? "copyLink" : "back";

    return onJoin ? "join" : "back";
  });

  $effect(() => {
    if (!tooEarly) return;

    const timer = setInterval(() => (nowMs = now()), 15_000);

    return () => clearInterval(timer);
  });

  const line = $derived.by(() => {
    if (closed) return m.calls_doorway_ended({ noun: callNoun() });
    if (tooEarly && scheduledFor !== null) return startsLine(scheduledFor, nowMs);

    return presenceLine(people, presentCount);
  });
</script>

{#snippet action()}
  {#if doorAction === "back"}
    <DoorwayPill tone="neutral" href={conversationPath}>
      <ArrowLeft />
      {m.calls_doorway_back_to_conversation()}
    </DoorwayPill>
  {:else if doorAction === "copyLink"}
    <DoorwayPill tone="neutral" onclick={onCopyLink}>
      <Link />
      {m.common_actions_copy_link()}
    </DoorwayPill>
  {:else}
    <DoorwayPill
      tone="join"
      disabled={joining}
      class="w-full @3xl/doorway:w-auto"
      onclick={() => onJoin?.(media.choice)}
    >
      {#if joining}
        <span class="flex size-5 shrink-0 items-center justify-center">
          <CallSpinner />
        </span>
        {m.calls_joining()}
      {:else}
        <Phone />
        {m.calls_doorway_join_now()}
      {/if}
    </DoorwayPill>
  {/if}
{/snippet}

{#snippet overlay()}
  {@render aside?.()}

  {#if joinFailed && !joining}
    <NoticeCard alert class="pr-3">{m.calls_join_failed({ noun: callNoun() })}</NoticeCard>
  {/if}
{/snippet}

<Doorway
  {meta}
  {callTitle}
  people={closed ? [] : people}
  {line}
  media={enterable ? media : null}
  {onMediaChange}
  {action}
  overlay={closed ? undefined : overlay}
/>
