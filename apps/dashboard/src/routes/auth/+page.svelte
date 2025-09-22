<script lang="ts">
  import { LoginForm } from "$lib/components/auth";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { onMount } from "svelte";

  onMount(() => {
    const errorParam = page.url.searchParams.get("er");

    if (errorParam === "noinvite") {
      toast.error("Invalid invitation link", {
        description: "The invitation link is missing or invalid. Please request a new invitation.",
      });
    }
  });
</script>

<LoginForm />
