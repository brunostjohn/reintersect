<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/database";
  import Bell from "@lucide/svelte/icons/bell";
  import Check from "@lucide/svelte/icons/check";
  import { Button, Popover, RadioGroup } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));
  const notificationMode = $derived<TeamNotificationMode>(
    teamMemberQuery.current?.notificationMode === "all" ? "all" : "relevant",
  );

  const z = useZero();
  let isPending = $state(false);
  let open = $state(false);

  const handleValueChange = async (newMode: string) => {
    if (isPending || newMode === notificationMode) return;

    try {
      isPending = true;

      const { client, server } = z.mutate(
        mutators.teamMember.setNotificationMode({
          teamSlug,
          notificationMode: newMode as TeamNotificationMode,
        }),
      );
      void server.then(
        (result) => {
          if (result.type === "error") {
            standardErrorHandler("Failed to update circle notifications", result.error);
          }
        },
        (error) => standardErrorHandler("Failed to update circle notifications", error),
      );

      const optimistic = await client.catch(() => ({ type: "error" as const }));
      if (optimistic.type === "error") return;

      open = false;
    } finally {
      isPending = false;
    }
  };
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
        disabled={!teamMemberQuery.current || isPending}
        aria-label="Circle notification settings"
      >
        <Bell class="size-[15px]" />
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-80 p-2" align="end">
    <div class="px-2 pb-2 pt-1">
      <p class="text-sm font-semibold">Notifications</p>
      <p class="mt-0.5 text-xs text-muted-foreground">Choose what should notify you here.</p>
    </div>
    <RadioGroup.Root
      aria-label="Circle notification mode"
      value={notificationMode}
      onValueChange={handleValueChange}
      disabled={isPending}
      class="gap-1"
    >
      <RadioGroup.Item value="all" aria-label="All activity" class="rounded-md">
        {#snippet child({ checked })}
          <div
            class="grid grid-cols-[1fr_auto] gap-x-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-muted"
            class:bg-muted={checked}
          >
            <p class="text-sm font-medium">All activity</p>
            <Check class={`mt-0.5 size-4 text-primary ${checked ? "" : "opacity-0"}`} />
            <p class="text-xs leading-relaxed text-muted-foreground">
              Every new post and reply in this circle.
            </p>
          </div>
        {/snippet}
      </RadioGroup.Item>
      <RadioGroup.Item value="relevant" aria-label="Relevant activity" class="rounded-md">
        {#snippet child({ checked })}
          <div
            class="grid grid-cols-[1fr_auto] gap-x-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-muted"
            class:bg-muted={checked}
          >
            <p class="text-sm font-medium">Relevant activity</p>
            <Check class={`mt-0.5 size-4 text-primary ${checked ? "" : "opacity-0"}`} />
            <p class="text-xs leading-relaxed text-muted-foreground">
              Direct mentions and activity on posts you follow.
            </p>
          </div>
        {/snippet}
      </RadioGroup.Item>
    </RadioGroup.Root>
  </Popover.Content>
</Popover.Root>
