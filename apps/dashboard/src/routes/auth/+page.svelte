<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { previewContinuation } from "$lib/components/agents/previewLink";
  import { LoginForm } from "$lib/components/auth";

  const continueTo = $derived(previewContinuation(page.url.searchParams.get("preview"), page.url));

  onMount(() => {
    const errorParam = page.url.searchParams.get("er");

    if (errorParam === "noinvite") {
      toast.error(m.auth_invalid_invite_title(), {
        description: m.auth_invalid_invite_description(),
      });
    }
  });
</script>

<LoginForm {continueTo} />
