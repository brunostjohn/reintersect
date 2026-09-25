<script lang="ts">
  import type { RichContentAction } from "@reintersect/tiptap-svelte";
  import Copy from "@lucide/svelte/icons/copy";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import {
    buildClipboardPayload,
    getRichContentActionRegistry,
    writeClipboardPayload,
  } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { formatForDisplay } from "@tanstack/svelte-hotkeys";
  import { getUrl, openUrlInNewContext, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    hasFollowingItems?: boolean;
  }

  const { hasFollowingItems = true }: Props = $props();

  const invocation = DropdownContextMenu.useContextMenuInvocation();
  const richContentActions = getRichContentActionRegistry();
  const selectionText = $derived(invocation.current?.selection?.text ?? "");
  const selectionPayload = $derived.by(() => {
    const { current } = invocation;
    if (!current?.selection) return null;

    return buildClipboardPayload({
      ranges: current.selection.ranges,
      container: current.trigger,
      plainText: current.selection.text,
    });
  });
  const linkHref = $derived.by(() => {
    const { current } = invocation;
    if (!current) return null;

    const link = current.target.closest<HTMLAnchorElement>("a[href]");
    if (!(link && current.trigger.contains(link))) return null;

    const url = getUrl(link.getAttribute("href"), link.ownerDocument.baseURI);
    return url && (url.protocol === "http:" || url.protocol === "https:") ? url.href : null;
  });
  const nodeActions = $derived.by(() => {
    const { current } = invocation;
    return current ? (richContentActions?.resolve(current.target, current.trigger) ?? []) : [];
  });
  const hasTargetActions = $derived(Boolean(selectionText || linkHref || nodeActions.length));

  const handleCopyError = standardErrorHandlerFactory(
    m.sidebar_chrome_context_copy_selection_failed(),
  );
  const handleCopyLinkError = standardErrorHandlerFactory(
    m.sidebar_chrome_context_copy_link_failed(),
  );

  const handleCopySelection = async () => {
    if (!selectionText) return;
    try {
      if (selectionPayload) {
        await writeClipboardPayload(selectionPayload);
      } else {
        await navigator.clipboard.writeText(selectionText);
      }
    } catch (error) {
      handleCopyError(error);
    }
  };

  const handleSearch = () => {
    const query = selectionText.trim();
    if (!query) return;

    const url = new URL("https://www.google.com/search");
    url.searchParams.set("q", query);
    openUrlInNewContext(url.toString());
  };

  const handleOpenLink = () => {
    if (linkHref) openUrlInNewContext(linkHref);
  };

  const handleCopyLink = async () => {
    if (!linkHref) return;
    try {
      await navigator.clipboard.writeText(linkHref);
    } catch (error) {
      handleCopyLinkError(error);
    }
  };

  const executeNodeAction = async (action: RichContentAction) => {
    try {
      await action.execute();
    } catch {
      // Registering nodes own feedback and error reporting.
    }
  };
</script>

<DropdownContextMenu.ContextOnly>
  {#if selectionText}
    <DropdownContextMenu.Item onSelect={handleCopySelection}>
      <Copy class="mr-2 size-4" />
      {m.common_actions_copy()}
      <DropdownContextMenu.Shortcut>{formatForDisplay("Mod+C")}</DropdownContextMenu.Shortcut>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item onSelect={handleSearch}>
      <Search class="mr-2 size-4" />
      {m.sidebar_chrome_context_search_google()}
      <span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
    </DropdownContextMenu.Item>
  {/if}

  {#if linkHref}
    {#if selectionText}
      <DropdownContextMenu.Separator />
    {/if}
    <DropdownContextMenu.Item onSelect={handleOpenLink}>
      <ExternalLink class="mr-2 size-4" />
      {m.sidebar_chrome_context_open_link()}
      <span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={handleCopyLink}>
      <LinkIcon class="mr-2 size-4" />
      {m.sidebar_chrome_context_copy_link_address()}
    </DropdownContextMenu.Item>
  {/if}

  {#if nodeActions.length > 0}
    {#if selectionText || linkHref}
      <DropdownContextMenu.Separator />
    {/if}
    {#each nodeActions as action (action.id)}
      <DropdownContextMenu.Item
        onSelect={() => void executeNodeAction(action)}
        disabled={!action.enabled}
      >
        <action.icon class="mr-2 size-4" />
        {action.label}
      </DropdownContextMenu.Item>
    {/each}
  {/if}

  {#if hasTargetActions && hasFollowingItems}
    <DropdownContextMenu.Separator />
  {/if}
</DropdownContextMenu.ContextOnly>
