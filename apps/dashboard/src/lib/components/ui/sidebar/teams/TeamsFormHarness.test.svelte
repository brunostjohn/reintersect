<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Dialog } from "@reintersect/ui";
  import CreateCirclePlayground from "./CreateCirclePlayground.svelte";
  import TeamsForm from "./TeamsForm.svelte";

  interface Props {
    loading?: boolean;
  }

  const { loading = false }: Props = $props();
</script>

<CreateCirclePlayground outcome="error" {loading}>
  <Dialog.Root open>
    <Dialog.Content>
      <Dialog.Title>{m.sidebar_circles_create_title()}</Dialog.Title>
      <TeamsForm kindChoice />
    </Dialog.Content>
  </Dialog.Root>
</CreateCirclePlayground>
