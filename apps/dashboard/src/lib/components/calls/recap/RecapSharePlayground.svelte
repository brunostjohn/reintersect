<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import RecapShareDialog from "./RecapShareDialog.svelte";

  interface Props {
    link: string;
    delayMs?: number;
  }

  const { link: sharedLink, delayMs = 1200 }: Props = $props();

  let open = $state(true);
  let link = $state<string | null>(null);
  let pending = $state<"create" | "stop" | null>(null);

  const settle = (kind: "create" | "stop", next: string | null) => {
    pending = kind;
    setTimeout(() => {
      link = next;
      pending = null;
    }, delayMs);
  };

  const noop = () => undefined;
</script>

<div class="p-6">
  <Button variant="outline" onclick={() => (open = true)}>{m.common_actions_share()}</Button>
</div>

<RecapShareDialog
  bind:open
  {link}
  {pending}
  onCreate={() => settle("create", sharedLink)}
  onStop={() => settle("stop", null)}
  onCopy={noop}
/>
