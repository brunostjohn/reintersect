<script lang="ts">
  import type { Snippet } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const auth = useAuthContext();
  setSendKeyPreferencesContext(auth.userId);
</script>

{@render children()}
