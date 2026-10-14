<script lang="ts">
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import ChatMessageEditor from "./ChatMessageEditor.svelte";

  interface Props {
    messageId: string;
    editKey: string;
    poll?: unknown;
  }

  const { messageId, editKey, poll }: Props = $props();

  setIsPhoneContext();
  setSendKeyPreferencesContext("user-test");
  setMentionAdapter({ search: () => Promise.resolve([]) });
  provideStoryZero(() => ({ current: poll, details: STORY_COMPLETE }));
</script>

<Tooltip.Provider>
  <ChatMessageEditor {messageId} {editKey} />
</Tooltip.Provider>
