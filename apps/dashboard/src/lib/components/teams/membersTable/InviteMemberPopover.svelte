<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Command, Drawer, IsPhone, Popover } from "@reintersect/ui";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { Debounced } from "runed";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    disabled?: boolean;
    slug: string;
  }

  const { disabled = false, slug }: Props = $props();

  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
  const isPhone = new IsPhone();
  let search = $state("");

  const searchValue = new Debounced(() => search, 500);
  const orgMembersQuery = useZeroQuery(() =>
    queries.orgs.orgMembers({
      search: searchValue.current,
    }),
  );

  const membersInCircleQuery = useZeroQuery(() =>
    queries.circles.members({ circleSlug: slug, searchValue: undefined }),
  );
  const isFetchingMembersNotInCircle = $derived(
    !(orgMembersQuery.current || membersInCircleQuery.current),
  );

  const membersNotInCircle = $derived(
    orgMembersQuery.current?.filter(
      (user) =>
        user.user &&
        !membersInCircleQuery.current?.some((member) => member.member?.userId === user.userId),
    ),
  );
  const z = useZero();

  const handleItemSelect = async (memberId: string) => {
    const { client, server } = z.mutate(
      mutators.teamMember.add({
        teamSlug: slug,
        memberId,
        id: createId(),
      }),
    );

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to add member", error);
    }

    server.catch(standardErrorHandlerFactory("Failed to add member"));
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={popoverOpen.current}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh]">
      <Drawer.Header class="text-left">
        <Drawer.Title>Add member</Drawer.Title>
        <Drawer.Description>
          Add a member to your Circle. They will be able to access it immediately.
        </Drawer.Description>
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">
        {@render content("mobile")}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={popoverOpen.current}>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content class="w-92 bg-transparent backdrop-blur-lg backdrop-saturate-150">
      <div class="grid gap-4 p-1">
        <div class="space-y-2">
          <h4 class="font-medium leading-none">Add member</h4>
          <p class="text-sm text-muted-foreground">
            Add a member to your Circle. They will be able to access it immediately.
          </p>
        </div>
        {@render content("desktop")}
      </div>
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Button {...props} class="ml-auto" variant="secondary" {disabled}>Add member</Button>
{/snippet}

{#snippet content(variant: "desktop" | "mobile")}
  <Command.Root
    class={variant === "mobile" ? "rounded-sm border shadow-md" : "rounded-sm border shadow-md md:min-w-[450px]"}
    shouldFilter={false}
  >
    <Command.Input placeholder="Search for a teammate..." bind:value={search} />

    <Command.List>
      <Command.Empty class="flex flex-col items-center justify-center gap-2 p-8 text-center">
        <p>We couldn't find the person you're looking for.</p>
        <p>To add someone to a circle, they must be a member of your workspace.</p>

        <Button
          variant="secondary"
          class="mt-2 bg-brand-600 text-white hover:bg-brand-700"
          onclick={() =>
            goto("/settings/workspace/members?invite=true", {
              state: { settingsReturnMeToUrl: page.url.pathname },
            })}
        >
          Invite new person
        </Button>
      </Command.Empty>
      {#if !isFetchingMembersNotInCircle && membersNotInCircle}
        {#each membersNotInCircle as member (member.id)}
          <Command.Item value={member.id} onSelect={() => handleItemSelect(member.id)}>
            <AvatarWrapper memberId={member.id} class="size-4" />
            <div class="flex flex-col">
              <span>
                {member.user?.firstName}
                {member.user?.lastName}
              </span>
              <span class="text-xs text-muted-foreground"> {member.user?.email} </span>
            </div>
          </Command.Item>
        {/each}
      {/if}
    </Command.List>
  </Command.Root>
{/snippet}
