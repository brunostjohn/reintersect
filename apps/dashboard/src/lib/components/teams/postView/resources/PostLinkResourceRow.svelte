<script module lang="ts">
  import type { ResourceChipState } from "./resourceChip";

  export type PostLinkDirection = Extract<
    ResourceChipState,
    "mentionedIn" | "mentions" | "related"
  >;

  export interface PostLinkRowData {
    readonly circleEmoji: string;
    readonly circleName: string;
    readonly direction: PostLinkDirection;
    readonly fromPostId: string;
    readonly href: string;
    readonly id: string;
    readonly kind: "mention" | "memory" | "similar";
    readonly postId: string;
    readonly reason: string | null;
    readonly score: number;
    readonly teamId: string;
    readonly title: string;
    readonly toPostId: string;
  }

  const ROW_CLASS =
    "relative flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 transition-colors [@media(hover:hover){&:hover:not(:has([data-resource-menu]:hover))}]:bg-muted/40";
  const LEAD_CLASS = "flex min-w-0 flex-1 items-start gap-2 rounded-lg";
</script>

<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link from "@lucide/svelte/icons/link";
  import Reply from "@lucide/svelte/icons/reply";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import { testIdProps } from "$lib/utils";
  import ResourceChip from "./ResourceChip.svelte";

  interface Props {
    row: PostLinkRowData;
    canManage: boolean;
    onopen: (row: PostLinkRowData) => void;
    onunlink: (row: PostLinkRowData) => void;
  }

  const { row, canManage, onopen, onunlink }: Props = $props();

  const replyComposer = useReplyComposerTarget();
  const prefetch = usePostPrefetchIntent(() => ({ postId: row.postId, teamId: row.teamId }));

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let insertedIntoReply = $state(false);

  const meta = $derived(row.direction === "related" ? row.reason : null);
  const canInsertIntoReply = $derived(replyComposer?.available === true);

  const insertIntoReply = () => {
    const inserted = replyComposer?.insertMention({
      itemType: "post",
      id: row.postId,
      text: row.title,
      emoji: row.circleEmoji,
      contextLabel: row.circleName,
    });
    if (inserted !== true) return;

    insertedIntoReply = true;

    analytics.capture("post_link_inserted", { kind: "post", source: "resource_ledger" });
  };

  const copyLink = async () => {
    try {
      await copyTextToClipboard(new URL(row.href, window.location.origin).toString());
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

{#snippet shell()}
  <div class={ROW_CLASS} {...testIdProps("postLinkRow")}>
    <a
      href={row.href}
      class={cn(
        LEAD_CLASS,
        "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
      )}
      onclick={() => onopen(row)}
      {@attach prefetch.intent}
    >
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="flex min-w-0 flex-col @sm:flex-row @sm:items-center @sm:gap-2">
          <span
            class="flex shrink-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground"
          >
            <span class="size-4 shrink-0 text-center leading-4" aria-hidden="true">
              {row.circleEmoji}
            </span>
            {row.circleName}
          </span>
          <span class="min-w-0 truncate text-[13px] leading-5 text-foreground" title={row.title}>
            {row.title}
          </span>
        </span>

        {#if meta}
          <span
            class="min-w-0 truncate text-[12px] leading-[1.3] text-muted-foreground"
            title={meta}
          >
            {meta}
          </span>
        {/if}
      </span>
    </a>

    <span class="relative z-10 flex shrink-0">
      <ResourceChip chipState={row.direction} reason={meta} testId="postLinkChip" />
    </span>

    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          {...testIdProps("postLinkMenu")}
          data-resource-menu
          variant="ghost"
          size="icon"
          aria-label={m.circles_resource_actions_label({ name: row.title })}
          class="relative z-10 size-6 shrink-0 rounded-md text-muted-foreground"
        >
          <Ellipsis class="size-4" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </div>
{/snippet}

<!-- biome-ignore lint/a11y/noStaticElementInteractions: propagation guard, not a control -->
<div class="contents" role="presentation" oncontextmenu={(event) => event.stopPropagation()}>
  <DropdownContextMenu.Root exclusive bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area class="block"> {@render shell()} </DropdownContextMenu.Area>

    {#if dropdownOpen || contextMenuOpen}
      <DropdownContextMenu.Content
        mobileAccessibleLabel={m.circles_resource_linked_conversation_actions()}
        onOpenAutoFocus={() => { insertedIntoReply = false; }}
        onCloseAutoFocus={(event) => { if (insertedIntoReply) event.preventDefault(); }}
      >
        <DropdownContextMenu.Item closeOnSelect onSelect={() => onopen(row)}>
          <ArrowUpRight class="mr-2 size-4" />
          {m.common_actions_open()}
        </DropdownContextMenu.Item>

        {#if canInsertIntoReply}
          <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={insertIntoReply}>
            <Reply class="mr-2 size-4" />
            {m.circles_insert_into_reply()}
          </DropdownContextMenu.Item>
        {/if}

        <DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
          <Link class="mr-2 size-4" />
          {m.common_actions_copy_link()}
        </DropdownContextMenu.Item>

        {#if canManage}
          <DropdownContextMenu.Separator />
          <DropdownContextMenu.Item closeOnSelect destructive onSelect={() => onunlink(row)}>
            <Unlink class="mr-2 size-4" />
            {m.circles_resource_unlink()}
          </DropdownContextMenu.Item>
        {/if}
      </DropdownContextMenu.Content>
    {/if}
  </DropdownContextMenu.Root>
</div>
