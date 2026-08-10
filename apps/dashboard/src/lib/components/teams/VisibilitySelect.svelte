<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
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
    server.catch(standardErrorHandlerFactory("Failed to update visibility"));

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to update visibility", error);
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
      aria-label="Circle visibility"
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
    <Select.Content class="w-72 rounded-[10px] p-0 shadow-lg">
      <Select.Item value="public" class="rounded-md py-2 pl-8 pr-2.5">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="text-[13px] font-medium text-foreground">Public</span>
          <p class="text-xs text-muted-foreground">
            Everyone in the workspace can find and read it
          </p>
        </div>
      </Select.Item>
      <Select.Item value="private" class="rounded-md py-2 pl-8 pr-2.5">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="text-[13px] font-medium text-foreground">Private</span>
          <p class="text-xs text-muted-foreground">Only invited members can access it</p>
        </div>
      </Select.Item>
    </Select.Content>
  </Select.Root>
</div>

<AlertDialog.Root bind:open={confirmPrivateOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Make this circle private?</AlertDialog.Title>
      <AlertDialog.Description>
        All members except Owners and Admins will be removed from this circle. They will need to be
        re-invited to see it again.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isUpdating}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isUpdating}
        onclick={confirmTransitionToPrivate}
      >
        {#if isUpdating}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Make Private
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
