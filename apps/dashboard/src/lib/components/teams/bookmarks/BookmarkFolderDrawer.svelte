<script lang="ts">
  import type { BookmarkRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Drawer } from "@reintersect/ui";
  import { Option } from "effect";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import BookmarkIcon from "./BookmarkIcon.svelte";
  import { siblingsOf } from "./bookmarkTree";
  import { useCircleBookmarks } from "./useCircleBookmarks.svelte";

  interface Props {
    teamId: string;
    folder: BookmarkRow | null;
    rows: ReadonlyArray<BookmarkRow>;
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }

  const { teamId, folder, rows, open, onOpenChange }: Props = $props();

  const bookmarks = useCircleBookmarks(() => ({ teamId, rows }));

  const originOf = Option.liftThrowable((href: string) => new URL(href).origin);

  const children = $derived(folder === null ? [] : siblingsOf({ rows, parentId: folder.id }));

  const isSameOrigin = (href: string | null) =>
    href !== null && Option.contains(originOf(href), page.url.origin);

  const openLink = (row: BookmarkRow) => {
    analytics.capture("circle_bookmark_opened", {
      target_circle_id: teamId,
      bookmark_id: row.id,
      bookmark_surface: "chips",
    });
    onOpenChange(false);
  };
</script>

<Drawer.Root {open} {onOpenChange}>
  <Drawer.Content class="max-h-[85dvh] overflow-hidden">
    <Drawer.Header class="px-4 pb-2 pt-4 text-left">
      <Drawer.Title class="flex min-w-0 items-center gap-2 text-base font-semibold">
        {#if folder}
          <BookmarkIcon emoji={folder.emoji} kind="folder" />
          <span class="min-w-0 truncate">{folder.name}</span>
        {/if}
      </Drawer.Title>
    </Drawer.Header>

    <div class="overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {#if children.length === 0}
        <p class="px-2 py-2.5 text-sm text-muted-foreground">
          {m.circles_bookmarks_folder_empty()}
        </p>
      {:else}
        <ul class="flex flex-col">
          {#each children as row (row.id)}
            {@const sameOrigin = isSameOrigin(row.href)}
            <li>
              <a
                href={row.href ?? undefined}
                class="flex min-w-0 items-center gap-2.5 rounded-md px-2 py-2.5 text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                target={sameOrigin ? undefined : "_blank"}
                rel={sameOrigin ? undefined : "noreferrer"}
                onclick={() => openLink(row)}
              >
                <BookmarkIcon
                  emoji={row.emoji}
                  kind="link"
                  favicon={bookmarks.faviconFor(row.href)}
                />
                <span class="min-w-0 truncate">{row.name}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </Drawer.Content>
</Drawer.Root>
