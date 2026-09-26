<script lang="ts">
  import type { Snippet } from "svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";

  interface Props {
    children: Snippet;
    post?: unknown;
  }

  const { children, post }: Props = $props();

  provideStoryZero(() => ({ current: post, details: STORY_COMPLETE }));
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  setIsPhoneContext();
</script>

{@render children()}
