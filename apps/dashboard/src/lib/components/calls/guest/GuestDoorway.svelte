<script lang="ts">
  import type { GuestDoorStatus } from "$lib/components/calls/guestRoute.svelte";
  import type { DoorwayMedia, DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { CallMediaChoice, CallMeta } from "$lib/components/calls/types";
  import type { GuestEntryDetails } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { isInJoinWindow } from "$lib/components/calls/callCardState";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import Doorway from "$lib/components/calls/preview/Doorway.svelte";
  import DoorwayPill from "$lib/components/calls/preview/DoorwayPill.svelte";
  import { presenceLine, startsLine } from "$lib/components/calls/preview/doorwayCopy";
  import WaitingPill from "$lib/components/calls/preview/WaitingPill.svelte";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import GuestFields from "./GuestFields.svelte";

  interface Props {
    status: GuestDoorStatus;
    meta: CallMeta;
    callTitle: string | null;
    people: readonly DoorwayPerson[];
    presentCount: number;
    media: DoorwayMedia;
    scheduledFor: number | null;
    waitingSince: number | null;
    details: GuestEntryDetails;
    error: string | null;
    joinFailed?: boolean;
    now?: () => number;
    onMediaChange: (choice: CallMediaChoice) => void;
    onJoin: (details: GuestEntryDetails) => void;
    onLeaveLobby: () => void;
  }

  const {
    status,
    meta,
    callTitle,
    people,
    presentCount,
    media,
    scheduledFor,
    waitingSince,
    details,
    error,
    joinFailed = false,
    now = Date.now,
    onMediaChange,
    onJoin,
    onLeaveLobby,
  }: Props = $props();

  const callNoun = useCallNoun();

  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

  let name = $state(untrack(() => details.name));
  let email = $state(untrack(() => details.email));
  let waited = $state(untrack(() => status === "lobby" || status === "scheduled"));

  const entering = $derived(status === "entry" || status === "entering");
  const closed = $derived(status === "ended" || status === "removed");
  const waitingNow = $derived(status === "lobby" || status === "scheduled");
  const holding = $derived(waitingNow || (waited && status === "joining"));
  const joining = $derived(status === "entering" || status === "joining");
  const ready = $derived(name.trim() !== "" && EMAIL_PATTERN.test(email.trim()));
  const nowMs = $derived(now());
  const startsLater = $derived(scheduledFor !== null && !isInJoinWindow(scheduledFor, nowMs));
  const line = $derived.by(() => {
    if (status === "ended") return m.calls_doorway_ended({ noun: callNoun() });
    if (status === "removed") return m.calls_guest_removed();
    if (startsLater && scheduledFor !== null) return startsLine(scheduledFor, nowMs);

    return presenceLine(people, presentCount);
  });
  const waitingLabel = $derived.by(() => {
    if (status === "joining") return m.calls_joining();
    if (status === "lobby") return m.calls_guest_waiting_lobby();

    return m.calls_guest_waiting_scheduled({ line });
  });

  $effect.pre(() => {
    if (waitingNow) waited = true;
    else if (status !== "joining") waited = false;
  });

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (status === "ready") {
      onJoin({ name: name.trim(), email: email.trim() });
      return;
    }
    if (status !== "entry" || !ready) return;

    onJoin({ name: name.trim(), email: email.trim().toLowerCase() });
  };
</script>

{#snippet brand()}
  <LogoOnly class="h-7 text-foreground @3xl/doorway:hidden" />
  <LogoWithText class="hidden h-5 w-fit text-foreground @3xl/doorway:block" />
{/snippet}

{#snippet fields()}
  {#if entering}
    <GuestFields bind:name bind:email disabled={status === "entering"} {error} />
  {/if}
{/snippet}

{#snippet leave(className: string)}
  <button
    type="button"
    class={cn(
      "rounded-full px-3 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    onclick={onLeaveLobby}
  >
    {m.calls_guest_leave()}
  </button>
{/snippet}

{#snippet waiting()}
  <div class="flex w-full items-center justify-center gap-1 @3xl/doorway:w-auto">
    <WaitingPill
      label={waitingLabel}
      sinceMs={status === "lobby" ? waitingSince : null}
      busy={status === "joining"}
      class="w-full @3xl/doorway:w-auto"
    />

    {@render leave(cn("hidden h-12 px-4 @3xl/doorway:block", !waitingNow && "invisible"))}
  </div>
{/snippet}

{#snippet action()}
  <DoorwayPill
    tone="join"
    type="submit"
    disabled={joining || (status === "entry" && !ready)}
    class="w-full @3xl/doorway:w-auto"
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
{/snippet}

{#snippet overlay()}
  <NoticeCard alert class="pr-3">{m.calls_join_failed({ noun: callNoun() })}</NoticeCard>
{/snippet}

{#snippet aside()}
  {#if holding}
    {@render leave(
      cn("bg-background/60 backdrop-blur-md @3xl/doorway:hidden", !waitingNow && "invisible"),
    )}
  {/if}
{/snippet}

<Doorway
  {meta}
  {callTitle}
  people={closed ? [] : people}
  {line}
  media={closed ? null : media}
  {onMediaChange}
  onsubmit={submit}
  {brand}
  {fields}
  action={closed || holding ? undefined : action}
  lead={holding ? waiting : undefined}
  {aside}
  overlay={joinFailed && !joining && !closed ? overlay : undefined}
/>
