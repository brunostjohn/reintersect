<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import TextSegmentRow from "./TextSegmentRow.svelte";

  type Props = ComponentProps<typeof TextSegmentRow>;

  const { core, turn, row }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
</script>

<QueryClientProvider client={queryClient}>
  <TextSegmentRow {core} {turn} {row} />
</QueryClientProvider>
