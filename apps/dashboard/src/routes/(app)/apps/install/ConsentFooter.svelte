<script lang="ts">
  import type { ConsentPending } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button } from "@reintersect/ui";

  interface Props {
    note?: string;
    approveLabel: string;
    approvingLabel: string;
    declineLabel: string;
    decliningLabel?: string;
    pending: ConsentPending | undefined;
    approveDisabled?: boolean;
    ondecline: () => void;
  }

  const {
    note,
    approveLabel,
    approvingLabel,
    declineLabel,
    decliningLabel = declineLabel,
    pending,
    approveDisabled = false,
    ondecline,
  }: Props = $props();
</script>

<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
  {#if note}
    <p class="text-pretty text-[13px] text-muted-foreground">{note}</p>
  {/if}
  <div class="flex flex-col-reverse gap-2 sm:ml-auto sm:shrink-0 sm:flex-row">
    <Button type="button" variant="outline" disabled={pending !== undefined} onclick={ondecline}>
      {#if pending === "decline"}
        <LoaderCircle class="animate-spin" aria-hidden="true" />
        {decliningLabel}
      {:else}
        {declineLabel}
      {/if}
    </Button>
    <Button
      type="submit"
      class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
      disabled={pending !== undefined || approveDisabled}
    >
      {#if pending === "approve"}
        <LoaderCircle class="animate-spin" aria-hidden="true" />
        {approvingLabel}
      {:else}
        {approveLabel}
      {/if}
    </Button>
  </div>
</div>
