<script lang="ts">
  import type { Snippet } from "svelte";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LinkIcon from "@lucide/svelte/icons/link";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { captureLinkOpened, linkJumpHref } from "./linkActions";
  import { useLinksListMenu } from "./linksMenu.svelte";

  interface Props {
    teamSlug: string;
    hrefFor: (postId: string) => string;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { teamSlug, hrefFor, children }: Props = $props();

  const menu = useLinksListMenu();
  const interaction = useChatInteraction();

  const open = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
    captureLinkOpened(interaction.teamId);
  };

  const copyLink = async (url: string) => {
    try {
      await copyTextToClipboard(url);
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };

  $effect(() => {
    const { open: shown } = menu;

    untrack(() => menu.follow(shown));
  });
</script>

<DropdownContextMenu.Root
  bind:dropdownOpen={menu.dropdownOpen}
  bind:contextMenuOpen={menu.contextMenuOpen}
  exclusive
>
  <DropdownContextMenu.Area shouldOpen={menu.shouldOpen}>
    {#snippet child({ props })}
      {@render children({ ...props, tabindex: undefined })}
    {/snippet}
  </DropdownContextMenu.Area>

  {#if menu.open && menu.row}
    {@const item = menu.row}
    {@const jumpHref = linkJumpHref({ share: item, teamSlug, hrefFor })}

    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.circle_chat_views_files_link_actions()}
      dropdownAlign="end"
      dropdownSideOffset={6}
      onCloseAutoFocus={menu.keepFocus}
    >
      <DropdownContextMenu.Item closeOnSelect onSelect={() => open(item.url)}>
        <ExternalLink class="mr-2 size-4" />
        {m.common_actions_open()}
      </DropdownContextMenu.Item>
      {#if jumpHref !== null}
        <DropdownContextMenu.Item
          closeOnSelect
          onSelect={() => void goto(jumpHref, { noScroll: true, keepFocus: true })}
        >
          <MessageSquareText class="mr-2 size-4" />
          {m.circle_chat_views_files_link_jump()}
        </DropdownContextMenu.Item>
      {/if}
      <DropdownContextMenu.Item closeOnSelect onSelect={() => void copyLink(item.url)}>
        <LinkIcon class="mr-2 size-4" />
        {m.common_actions_copy_link()}
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  {/if}
</DropdownContextMenu.Root>
