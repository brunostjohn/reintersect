<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";

  interface Props {
    line: string;
    onRetry: () => void;
  }

  const { line, onRetry }: Props = $props();
</script>

<div
  role="alert"
  data-testid="connect-viewer-error"
  class="flex flex-col items-start gap-3 rounded-lg border border-border px-4 py-3"
>
  <p class="text-sm">{line}</p>
  <Button variant="outline" size="sm" onclick={onRetry}>{m.common_actions_try_again()}</Button>
</div>
