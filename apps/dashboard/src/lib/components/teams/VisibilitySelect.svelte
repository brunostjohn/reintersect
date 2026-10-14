<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants, cn, Select } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const visibility = $derived(thisCircleQuery.current?.visibility ?? "public");

  const z = useZero();
  let isUpdating = $state(false);
  let confirmPrivateOpen = $state(false);

  const handleValueChange = async (newVisibility: string) => {
    if (isUpdating || newVisibility === visibility) return;

    if (newVisibility === "private") {
      confirmPrivateOpen = true;
      return;
    }

    await applyVisibilityChange(newVisibility);
  };

  const applyVisibilityChange = async (newVisibility: string) => {
    const teamId = thisCircleQuery.current?.id;
    if (!teamId) return;

    isUpdating = true;

    const mutator =
      newVisibility === "public"
        ? mutators.team.transitionToPublic({ id: teamId, createdAt: Date.now() })
        : mutators.team.transitionToPrivate({ id: teamId });

    const { client, server } = z.mutate(mutator);
    server.catch(standardErrorHandlerFactory(m.circles_visibility_update_failed()));

    try {
      await client;
    } catch (error) {
      standardErrorHandler(m.circles_visibility_update_failed(), error);
    }
    isUpdating = false;
  };

  const confirmTransitionToPrivate = async () => {
    confirmPrivateOpen = false;
    await applyVisibilityChange("private");
  };
</script>

<div class="shrink-0">
  <Select.Root
    onValueChange={handleValueChange}
    disabled={isUpdating}
    value={visibility}
    type="single"
  >
    <Select.Trigger
      aria-label={m.circles_visibility_label()}
      class="h-9 w-auto max-w-none gap-2 overflow-hidden border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0"
    >
      <div class="flex items-center gap-2 overflow-hidden">
        {#if visibility === "public"}
          <Globe class="size-3.5 text-muted-foreground" strokeWidth={1.75} />
        {:else}
          <Lock class="size-3.5 text-muted-foreground" strokeWidth={1.75} />
        {/if}
        <span class="capitalize">{visibility}</span>
        <LoaderCircle
          class={cn("size-3.5 animate-spin transition-opacity", {
            "opacity-0": !isUpdating,
          })}
        />
      </div>
    </Select.Trigger>
    <Select.Content class="w-72">
      <Select.Item value="public">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
            <Globe class="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
            {m.circles_visibility_public()}
          </span>
          <p class="text-xs text-muted-foreground">
            {m.circles_visibility_public_description()}
          </p>
        </div>
      </Select.Item>
      <Select.Item value="private">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
            <Lock class="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
            {m.circles_visibility_private()}
          </span>
          <p class="text-xs text-muted-foreground">
            {m.circles_visibility_private_description()}
          </p>
        </div>
      </Select.Item>
    </Select.Content>
  </Select.Root>
</div>

<AlertDialog.Root bind:open={confirmPrivateOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.circles_visibility_make_private_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.circles_visibility_make_private_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isUpdating}>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isUpdating}
        onclick={confirmTransitionToPrivate}
      >
        {#if isUpdating}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.circles_visibility_make_private_action()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
