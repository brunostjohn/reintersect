<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import Users from "@lucide/svelte/icons/users";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { AlertDialog, buttonVariants, cn, Select } from "@reintersect/ui";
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
    isUpdating = true;

    const teamId = thisCircleQuery.current?.id;
    if (!teamId) return;

    const mutator =
      newVisibility === "public"
        ? mutators.team.transitionToPublic({ id: teamId })
        : mutators.team.transitionToPrivate({ id: teamId });

    const { client, server } = z.mutate(mutator);

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to update visibility", error);
    } finally {
      isUpdating = false;
    }

    server.catch(standardErrorHandlerFactory("Failed to update visibility"));
  };

  const confirmTransitionToPrivate = async () => {
    confirmPrivateOpen = false;
    await applyVisibilityChange("private");
  };
</script>

<div class="flex flex-col gap-2">
  <p class="text-sm font-medium">Visibility</p>
  <Select.Root
    onValueChange={handleValueChange}
    disabled={isUpdating}
    value={visibility}
    type="single"
  >
    <Select.Trigger class="w-full max-w-48 justify-between overflow-hidden !text-primary">
      <div class="flex items-center gap-2 overflow-hidden">
        {#if visibility === "public"}
          <Users class="size-4" />
        {:else}
          <Lock class="size-4" />
        {/if}
        <span>{visibility}</span>
        <LoaderCircle
          class={cn("ml-auto size-4 animate-spin transition-opacity", {
            "opacity-0": !isUpdating,
          })}
        />
      </div>
    </Select.Trigger>
    <Select.Content class="backdrop-blur-xl backdrop-saturate-150">
      <Select.Item value="public">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="flex items-center gap-1 text-primary">
            <Users class="size-4" />
            Public
          </span>
          <p class="text-xs text-muted-foreground">
            Everyone in your workspace can see this circle.
          </p>
        </div>
      </Select.Item>
      <Select.Item value="private">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="flex items-center gap-1 text-primary">
            <Lock class="size-4" />
            Private
          </span>
          <p class="text-xs text-muted-foreground">Only invited members can see this circle.</p>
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
