<script lang="ts">
  import type { Snippet } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useAgentNoun } from "$lib/preferences/agentNoun.svelte";
  import { useCircleNavExpansion } from "$lib/preferences/circleNavExpansion.svelte";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";
  import { useSidebarLayout } from "$lib/preferences/sidebarLayout.svelte";
  import { useSidebarSections } from "$lib/preferences/sidebarSections.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const auth = useAuthContext();

  setSendKeyPreferencesContext(auth.userId);
  useAgentNoun().bindUser(auth.userId);
  useSidebarSections().bindUser(auth.userId);
  useSidebarLayout().bindUser(auth.userId);
  useCircleNavExpansion().bindUser(auth.userId);
  useConversationPanelPreferences().bindUser(auth.userId);
</script>

{@render children()}
