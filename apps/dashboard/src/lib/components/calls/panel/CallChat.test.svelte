<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CallChatMessage, CallDoIt, CallViewerKind } from "$lib/components/calls/types";
  import type { CallChatConversation } from "./callChatSurface.svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import CallChat from "./CallChat.svelte";
  import { provideCallChatConversation } from "./callChatSurface.svelte";

  interface Props {
    messages: readonly CallChatMessage[];
    viewer: CallViewerKind;
    onSend: (body: JSONContent) => void;
    onReact?: (messageId: string, emoji: string) => void;
    systemLines?: readonly CallDoIt[];
    conversation?: CallChatConversation;
  }

  const {
    messages,
    viewer,
    onSend,
    onReact = () => undefined,
    systemLines,
    conversation,
  }: Props = $props();

  setIsPhoneContext();
  provideCallChatConversation(() => conversation);

  if (untrack(() => viewer === "member")) {
    setSendKeyPreferencesContext("user-test");
    setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  }
</script>

<Tooltip.Provider>
  <CallChat
    {messages}
    {viewer}
    selfIdentity="member:me"
    {onSend}
    onRetry={() => undefined}
    {onReact}
    {systemLines}
  />
</Tooltip.Provider>
