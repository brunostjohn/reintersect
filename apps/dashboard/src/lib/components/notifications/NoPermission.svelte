<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Card } from "@reintersect/ui";

  interface Props {
    dismiss: () => void;
    enable: () => void;
    isPending: boolean;
  }

  const { dismiss, enable, isPending }: Props = $props();
</script>

<Card.Root class="flex items-center gap-3 rounded-xl border-border/70 p-4 align-middle shadow-none">
  <div class="flex size-12 min-h-12 min-w-12 items-center justify-center rounded-full bg-muted">
    <Bell class="size-6 max-h-6 min-h-6 min-w-6 max-w-6" />
  </div>
  <div>
    <p class="text-lg font-semibold">{m.common_labels_notifications()}</p>
    <p class="text-sm text-muted-foreground">
      {m.notifications_permission_description()}
    </p>
  </div>
  <div class="ml-auto flex items-center gap-2">
    <Button variant="outline" onclick={dismiss} disabled={isPending}
      >{m.common_actions_dismiss()}</Button
    >
    <Button onclick={enable} disabled={isPending}>
      {#if isPending}
        <LoaderCircle class="size-4 animate-spin" />
        {m.notifications_permission_enabling()}
      {:else}
        {m.common_actions_enable()}
      {/if}
    </Button>
  </div>
</Card.Root>
