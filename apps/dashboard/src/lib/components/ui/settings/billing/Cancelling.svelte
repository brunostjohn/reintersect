<script lang="ts">
  import AlertTriangle from "@lucide/svelte/icons/alert-triangle";

  interface Props {
    cancelWhen: string;
  }

  const { cancelWhen }: Props = $props();
</script>

<div
  class="flex items-center gap-3 rounded-md border border-destructive/30 bg-destructive/20 p-4 text-sm font-medium"
>
  <AlertTriangle class="shrink-0 text-destructive" />
  <div class="flex flex-col gap-4">
    <p>
      Your subscription will be cancelled on {cancelWhen}. If you would like to continue using
      Reintersect, please go to Stripe and undo the cancellation.
    </p>
  </div>
</div>
