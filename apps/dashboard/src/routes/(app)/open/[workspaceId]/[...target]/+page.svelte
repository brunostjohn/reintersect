<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/sveltekit";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { Option } from "effect";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    openInWorkspace,
    openInWorkspaceIntent,
  } from "$lib/components/openInWorkspace/openInWorkspace";

  const authContext = useAuthContext();
  const queryClient = useQueryClient();

  const goHome = () => goto(resolve("/"), { replaceState: true });

  const open = async () => {
    const intent = openInWorkspaceIntent({
      workspaceId: page.params.workspaceId,
      target: page.params.target,
      search: page.url.search,
      hash: page.url.hash,
    });

    if (Option.isNone(intent)) {
      await goHome();
      return;
    }

    try {
      const outcome = await openInWorkspace({
        currentOrganizationId: authContext.orgId,
        intent: intent.value,
        queryClient,
      });

      if (outcome === "notMember") {
        toast.error(m.sidebar_open_in_workspace_not_member());
        await goHome();
      }
    } catch (error) {
      captureException(error);
      toast.error(m.sidebar_open_in_workspace_failed(), {
        description: m.common_feedback_try_again_sentence(),
      });
      await goHome();
    }
  };

  onMount(() => {
    void open();
  });
</script>

<svelte:head>
  <title>{m.sidebar_open_in_workspace_opening()}</title>
</svelte:head>

<div
  class="flex min-h-48 items-center justify-center gap-2 text-muted-foreground"
  aria-live="polite"
>
  <LoaderCircle aria-hidden="true" class="size-5 animate-spin" />
  <span>{m.sidebar_open_in_workspace_opening()}</span>
</div>
