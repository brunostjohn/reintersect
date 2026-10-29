<script lang="ts">
  import SteerInput from "./SteerInput.svelte";

  interface Props {
    defaultInstruction?: string;
  }

  const { defaultInstruction }: Props = $props();

  let open = $state(true);
  let outcome = $state("");

  const close = (next: string) => {
    open = false;
    outcome = next;
  };
</script>

<div class="flex min-h-40 flex-col items-start gap-3 bg-background p-6 text-foreground">
  {#if open}
    <SteerInput
      agent="Agent"
      {defaultInstruction}
      onSubmit={(instruction) => close(`Rewrite asked: ${instruction}`)}
      onCancel={() => close("Cancelled")}
    />
  {:else}
    <button
      type="button"
      class="h-7 rounded-md px-2 text-[13px] font-medium hover:bg-muted/60"
      onclick={() => (open = true)}
    >
      Open again
    </button>
  {/if}
  <p role="status" class="m-0 text-xs text-muted-foreground">{outcome || "Waiting for Enter"}</p>
</div>
