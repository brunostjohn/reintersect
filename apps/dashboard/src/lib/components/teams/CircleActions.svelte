<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Settings from "@lucide/svelte/icons/settings";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    slug: string;
    onLeaveRequest?: () => void;
  }

  const { slug, onLeaveRequest }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
  const canAddMembers = $derived(canEdit && thisCircleQuery.current?.visibility === "private");

  const copyCircleLink = () => {
    void copyTextToClipboard(page.url.href).catch((error) => {
      standardErrorHandler("Failed to copy circle link", error);
    });
  };
</script>

{#if canAddMembers}
  <DropdownContextMenu.Item onSelect={() => openAddMembersDialog(slug)}>
    <UserPlus class="mr-2 size-4" />
    <span>Add members</span>
  </DropdownContextMenu.Item>
{/if}

{#if canEdit}
  <DropdownContextMenu.Item
    onSelect={() => {
      void goto(`/settings/circle/${slug}`, {
        state: { settingsReturnMeToUrl: page.url.pathname },
      });
    }}
  >
    <Settings class="mr-2 size-4" />
    <span>Edit circle</span>
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Item onSelect={copyCircleLink}>
  <Copy class="mr-2 size-4" />
  <span>Copy link</span>
</DropdownContextMenu.Item>

{#if !isPublic}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item destructive onSelect={() => onLeaveRequest?.()}>
    <LogOut class="mr-2 size-4" />
    <span>Leave circle</span>
  </DropdownContextMenu.Item>
{/if}
