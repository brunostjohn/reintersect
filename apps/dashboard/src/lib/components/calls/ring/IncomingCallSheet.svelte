<script lang="ts">
  import type { DmCallPartner } from "$lib/components/calls/dm/types";
  import type { IncomingCallLayout, IncomingCallPhase } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Shimmer } from "@reintersect/ui";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    caller: DmCallPartner;
    phase: IncomingCallPhase;
    layout: IncomingCallLayout;
    onJoin: () => void;
    onDecline: () => void;
    onCallBack?: () => void;
    onDismiss: () => void;
    class?: string;
  }

  const {
    caller,
    phase,
    layout,
    onJoin,
    onDecline,
    onCallBack,
    onDismiss,
    class: className,
  }: Props = $props();

  const phone = $derived(layout === "phone");
  const joining = $derived(phase === "joining");
  const missed = $derived(phase === "missed");

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || joining) return;

    event.stopPropagation();

    if (missed) onDismiss();
    else onDecline();
  };
</script>

<div
  role="dialog"
  aria-modal="false"
  aria-label={m.calls_dm_ring_sheet_label({ name: caller.name })}
  tabindex="-1"
  {onkeydown}
  class={cn(
    "@container/ring flex w-full flex-col gap-3 rounded-2xl border border-card-foreground/15 bg-primary-foreground/90 p-3 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:bg-muted dark:backdrop-brightness-75",
    !phone && "@[22rem]/ring:flex-row @[22rem]/ring:items-center",
    className,
  )}
  data-incoming-call={phase}
>
  <div class="flex min-w-0 flex-1 items-center gap-3">
    <AvatarWrapper
      sizes={phone ? "48px" : "40px"}
      memberId={caller.memberId}
      user={caller.user}
      class={cn("shrink-0", phone ? "size-12" : "size-10")}
    />

    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <p class="truncate text-sm font-semibold leading-5">{caller.name}</p>
      {#if missed}
        <p class="text-xs leading-4 text-muted-foreground">{m.calls_dm_ring_missed()}</p>
      {:else}
        <Shimmer class="text-xs leading-4 text-muted-foreground">
          {m.calls_dm_ring_incoming()}
        </Shimmer>
      {/if}
    </div>

    {#if missed}
      <Button
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.common_actions_dismiss()}
        onclick={onDismiss}
      >
        <X class="size-4" />
      </Button>
    {/if}
  </div>

  {#if missed}
    {#if onCallBack}
      <Button
        variant="outline"
        class={cn(
          "shrink-0 gap-2 rounded-full border-card-foreground/15 bg-transparent px-4",
          phone ? "h-12 w-full text-sm" : "h-9 text-[13px]",
        )}
        onclick={onCallBack}
      >
        <Phone class="size-4" />
        {m.calls_dm_ring_call_back()}
      </Button>
    {/if}
  {:else}
    <div class={cn("flex shrink-0 items-center gap-2", phone && "grid grid-cols-2 gap-3")}>
      <Button
        variant="destructive"
        class={cn("shrink-0 gap-2 rounded-full", phone ? "h-12 text-sm" : "size-10 p-0")}
        aria-label={m.calls_dm_ring_decline_label({ name: caller.name })}
        disabled={joining}
        onclick={onDecline}
      >
        <PhoneOff class={phone ? "size-5" : "size-4"} />
        {#if phone}
          {m.calls_dm_ring_decline()}
        {/if}
      </Button>

      <Button
        class={cn(
          "shrink-0 gap-2 rounded-full bg-brand-600 text-white hover:bg-brand-700",
          phone ? "h-12 text-sm" : "h-10 px-4 text-[13px]",
        )}
        aria-label={m.calls_dm_ring_join_label({ name: caller.name })}
        aria-busy={joining || undefined}
        disabled={joining}
        onclick={onJoin}
      >
        {#if joining}
          <span class="flex size-5 shrink-0 items-center justify-center">
            <CallSpinner />
          </span>
          {m.calls_joining()}
        {:else}
          <Phone class={phone ? "size-5" : "size-4"} />
          {m.calls_dm_ring_join()}
        {/if}
      </Button>
    </div>
  {/if}
</div>
