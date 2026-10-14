<script lang="ts">
  import type { HTMLLiAttributes } from "svelte/elements";
  import type { CircleBookmarkSurface } from "$lib/analytics";
  import type { BookmarkRow } from "./types";
  import type { CircleBookmarksState } from "./useCircleBookmarks.svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { Option } from "effect";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import BookmarkRowMenuItems from "./BookmarkRowMenuItems.svelte";
  import {
    BOOKMARK_CHILD_INDENT_CLASS,
    BOOKMARK_ROW_ACTION_CLASS,
    BOOKMARK_ROW_CLASS,
    BOOKMARK_ROW_CONTROL_CLASS,
    BOOKMARK_ROW_SURFACE_CLASS,
  } from "./bookmarkRowStyles";

  interface Props extends HTMLLiAttributes {
    row: BookmarkRow;
    depth: 0 | 1;
    teamId: string;
    canManage: boolean;
    state: CircleBookmarksState;
    folders: ReadonlyArray<BookmarkRow>;
    surface?: CircleBookmarkSurface;
    actionsVisible?: boolean;
    onMoveToFolder?: (id: string, folderId: string | null) => void;
  }

  const {
    row,
    depth,
    teamId,
    canManage,
    state: bookmarks,
    folders,
    surface = "sidebar",
    actionsVisible = false,
    onMoveToFolder,
    class: className,
    ...rest
  }: Props = $props();

  const originOf = Option.liftThrowable((href: string) => new URL(href).origin);

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);

  const menuOpen = $derived(dropdownOpen || contextMenuOpen);
  const sameOrigin = $derived(
    row.href !== null && Option.contains(originOf(row.href), page.url.origin),
  );

  const captureOpened = () => {
    analytics.capture("circle_bookmark_opened", {
      target_circle_id: teamId,
      bookmark_id: row.id,
      bookmark_surface: surface,
    });
  };
</script>

<DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen>
  <DropdownContextMenu.Area>
    {#snippet child({ props })}
      <li
        {...props}
        {...rest}
        class={cn(BOOKMARK_ROW_CLASS, depth === 1 && BOOKMARK_CHILD_INDENT_CLASS, className)}
        data-bookmark-row=""
      >
        <div class={BOOKMARK_ROW_SURFACE_CLASS}>
          <a
            href={row.href ?? undefined}
            class={BOOKMARK_ROW_CONTROL_CLASS}
            target={sameOrigin ? undefined : "_blank"}
            rel={sameOrigin ? undefined : "noreferrer"}
            onclick={captureOpened}
          >
            <BookmarkIcon
              emoji={row.emoji}
              kind={row.kind}
              favicon={bookmarks.faviconFor(row.href)}
            />
            <span class="min-w-0 truncate">{row.name}</span>
          </a>
          <DropdownContextMenu.Button>
            {#snippet child({ props: dropdownProps })}
              <Button
                {...dropdownProps}
                variant="ghost"
                class={cn(BOOKMARK_ROW_ACTION_CLASS, (menuOpen || actionsVisible) && "opacity-100")}
                aria-label={m.common_a11y_actions_for({ name: row.name })}
              >
                <Ellipsis />
              </Button>
            {/snippet}
          </DropdownContextMenu.Button>
        </div>
      </li>
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_bookmarks_actions_label()}
    onCloseAutoFocus={(event) => event.preventDefault()}
  >
    <BookmarkRowMenuItems {row} {teamId} {canManage} state={bookmarks} {folders} {onMoveToFolder} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
