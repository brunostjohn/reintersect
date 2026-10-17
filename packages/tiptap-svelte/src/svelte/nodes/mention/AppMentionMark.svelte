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
  const app = $derived(imageUrl == null ? adapter?.appOf(installId) : undefined);
  const src = $derived(imageUrl ?? app?.iconUrl);
</script>

<AppMark {src} srcset={app?.iconSrcset} {size} />
