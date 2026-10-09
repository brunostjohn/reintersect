<script lang="ts">
  import type { StoryMode } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import PassportChrome from "./PassportChrome.svelte";

  interface Props {
    mode: StoryMode;
    onClose: () => void;
    onShare?: () => void;
  }

  const { mode, onClose, onShare }: Props = $props();
</script>

<Tooltip.Provider>
  <PassportChrome {mode} {onClose} {onShare} />
</Tooltip.Provider>
