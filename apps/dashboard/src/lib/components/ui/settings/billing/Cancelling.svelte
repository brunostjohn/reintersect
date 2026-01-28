<script lang="ts">
  import { AlertTriangle } from "@reintersect/ui/icons";

  interface Props {
    cancelWhen: string;
  }

  const { cancelWhen }: Props = $props();
</script>

<div
  class="border-destructive/30 bg-destructive/20 flex items-center gap-3 rounded-md border p-4 text-sm font-medium text-red-500"
>
  <AlertTriangle />
  <div class="flex flex-col gap-4">
    <p>
      Your subscription will be cancelled on {cancelWhen}. If you would like to continue using
      Reintersect, please go to Stripe and undo the cancellation.
    </p>
  </div>
</div>
