<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import CallPanel from "./CallPanel.svelte";

  const props: ComponentProps<typeof CallPanel> = $props();

  setIsPhoneContext();
  setSendKeyPreferencesContext("user-test");
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  setStoryZero(() => ({ current: undefined, details: COMPLETE }));
</script>

<Tooltip.Provider>
  <CallPanel {...props} />
</Tooltip.Provider>
