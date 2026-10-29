<script lang="ts">
  import { useHocuspocusEvent } from "#accessors.svelte.ts";

  interface Props {
    onEvent: (payload: string) => void;
  }

  const { onEvent }: Props = $props();

  useHocuspocusEvent("stateless", ({ payload }) => onEvent(payload));
</script>
