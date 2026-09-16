<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { previewContinuation } from "$lib/components/agents/previewLink";
  import { LoginForm } from "$lib/components/auth";

  const continueTo = $derived(previewContinuation(page.url.searchParams.get("preview"), page.url));

  onMount(() => {
    const errorParam = page.url.searchParams.get("er");

    if (errorParam === "noinvite") {
      toast.error("Invalid invitation link", {
        description: "The invitation link is missing or invalid. Please request a new invitation.",
      });
    }
  });
</script>

<LoginForm {continueTo} />
