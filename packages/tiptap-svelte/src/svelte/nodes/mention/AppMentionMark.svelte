<script lang="ts">
  import AppMark from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";
  import { useAppMentionAdapter } from "./appMentionAdapter";

  interface Props {
    installId: string;
    imageUrl?: string | null;
    size: "chip" | "row";
  }

  const { installId, imageUrl, size }: Props = $props();

  const adapter = useAppMentionAdapter();
  const src = $derived(imageUrl ?? adapter?.appOf(installId)?.iconUrl);
</script>

<AppMark {src} {size} />
