<script lang="ts">
  import type { PublicLinkListItem } from "$lib/components/publicLinks/types";
  import type { PublicLinksCopySurface } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import BookUser from "@lucide/svelte/icons/book-user";
  import Bot from "@lucide/svelte/icons/bot";
  import Copy from "@lucide/svelte/icons/copy";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Flag from "@lucide/svelte/icons/flag";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    cn,
    copyTextToClipboard,
    DropdownContextMenu,
    Tooltip,
    useActionFeedback,
    useTimestamp,
  } from "@reintersect/ui";
  import { Check, Ellipsis, LoaderCircle, X } from "lucide";
  import { MorphIcon } from "morphicons/svelte";
  import { goto } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import CopyFeedbackIcon from "$lib/components/copyFeedback/CopyFeedbackIcon.svelte";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useAgentNoun } from "$lib/preferences";

  type CopySource = "button" | "menu";

  interface Props {
    item: PublicLinkListItem;
    surface: PublicLinksCopySurface;
    divided: boolean;
    showSharer?: boolean;
    onStop: (item: PublicLinkListItem) => void;
  }

  const { item, surface, divided, showSharer = false, onStop }: Props = $props();

  const agentNoun = useAgentNoun();

  const KIND_ICONS = {
    post: MessagesSquare,
    decision: Gavel,
    agentChat: Bot,
    passport: BookUser,
    callRecap: Phone,
    chatMessage: MessageSquare,
    chatConversation: MessagesSquare,
    chatOutcome: Flag,
    story: BookOpenText,
  };
  const KIND_LABELS = {
    post: () => m.public_links_row_kind_post(),
    decision: () => m.public_links_row_kind_decision(),
    agentChat: () => m.public_links_row_kind_chat({ nounTitle: agentNoun.title }),
    passport: () => m.public_links_row_kind_passport(),
    callRecap: () => m.public_links_row_kind_recap(),
    chatMessage: () => m.public_links_row_kind_message(),
    chatConversation: () => m.public_links_row_kind_post(),
    chatOutcome: () => m.public_links_row_kind_outcome(),
    story: () => m.public_links_row_kind_story(),
  };
  const MENU_ICONS = { idle: Ellipsis, running: LoaderCircle, completed: Check, failed: X };

  const rowKind = $derived(
    item.kind === "chatConversation" && item.shape === "outcome" ? "chatOutcome" : item.kind,
  );
  const KindIcon = $derived(KIND_ICONS[rowKind]);
  const kindLabel = $derived(KIND_LABELS[rowKind]());
  const snapshotAt = $derived(new Date(item.snapshotAt));
  const timestamp = useTimestamp(() => ({ time: snapshotAt }));
  const timeLabel = $derived(
    item.snapshotAt > item.sharedAt
      ? m.public_links_row_updated({ time: timestamp.time })
      : m.public_links_row_shared({ time: timestamp.time }),
  );
  const sharer = $derived(showSharer ? item.sharer : null);

  let copySource = $state<CopySource>("button");

  const feedback = useActionFeedback(() =>
    copyFeedbackOptions({
      label: m.common_actions_copy_link(),
      errorToast: m.common_feedback_couldnt_copy_link(),
    }),
  );

  const statusFor = (source: CopySource) => (copySource === source ? feedback.status : "idle");

  const buttonStatus = $derived(statusFor("button"));
  const menuStatus = $derived(statusFor("menu"));
  const copyTooltip = $derived(
    copySource === "button" ? feedback.tooltip : m.common_actions_copy_link(),
  );
  const menuAnnouncement = $derived.by(() => {
    if (menuStatus === "completed") return m.common_status_copied();
    if (menuStatus === "failed") return m.common_feedback_copy_failed_try_again();

    return "";
  });

  const copyLink = async () => {
    await copyTextToClipboard(item.url);
    analytics.capture("public_link_copied", {
      link_kind: item.kind,
      target_link_id: item.id,
      link_surface: surface,
    });
  };

  const copy = (source: CopySource) => {
    if (feedback.running) return;

    copySource = source;
    void feedback.run(copyLink).catch(() => undefined);
  };
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
<div role="listitem" class={cn("@container", divided && "border-t border-border/70")}>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <div class="flex items-center gap-3 px-4 py-3 @sm:px-5">
        <span
          class="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 text-muted-foreground"
          aria-hidden="true"
        >
          <KindIcon class="size-4" />
        </span>

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            class="max-w-full self-start truncate rounded-sm text-sm font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->
            {item.title}<span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
          </a>
          <p
            class="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted-foreground"
          >
            <span class="shrink-0 whitespace-nowrap">{kindLabel}</span>
            {#if item.circle}
              <span class="shrink-0" aria-hidden="true">·</span>
              <span class="flex min-w-0 items-center gap-1">
                {#if item.circle.emoji}
                  <span class="shrink-0 leading-none" aria-hidden="true">{item.circle.emoji}</span>
                {/if}
                <span class="min-w-0 truncate">{item.circle.name}</span>
              </span>
            {/if}
            {#if sharer}
              <span class="shrink-0" aria-hidden="true">·</span>
              <span class="flex min-w-0 items-center gap-1">
                <RowAvatar
                  sizes="16px"
                  memberId={sharer.memberId}
                  user={sharer}
                  class="size-4 shrink-0"
                />
                <span class="min-w-0 truncate">{sharer.name}</span>
              </span>
            {/if}
            <span class="shrink-0" aria-hidden="true">·</span>
            <time
              class="shrink-0 whitespace-nowrap"
              datetime={snapshotAt.toISOString()}
              title={snapshotAt.toLocaleString()}
            >
              {timeLabel}
            </time>
          </p>
        </div>

        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="ghost"
                size="icon"
                class="hidden size-8 shrink-0 text-muted-foreground @sm:inline-flex"
                aria-label={m.common_actions_copy_link()}
                aria-busy={buttonStatus === "running" || undefined}
                onclick={() => copy("button")}
              >
                <CopyFeedbackIcon status={buttonStatus} />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{copyTooltip}</Tooltip.Content>
        </Tooltip.Root>

        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 text-muted-foreground"
              aria-label={m.common_a11y_actions_for({ name: item.title })}
              aria-busy={menuStatus === "running" || undefined}
            >
              <MorphIcon
                icon={MENU_ICONS[menuStatus]}
                spring="snappy"
                reducedMotion="user"
                class={cn(
                  "size-4 transition-colors",
                  menuStatus === "running" && "animate-spin",
                  menuStatus === "completed" && "text-green-600 dark:text-green-400",
                  menuStatus === "failed" && "text-destructive",
                )}
              />
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>
        <span class="sr-only" aria-live="polite">{menuAnnouncement}</span>
      </div>
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={item.title}>
      <DropdownContextMenu.Item onSelect={() => copy("menu")}>
        <Copy class="mr-2 size-4" />
        <span>{m.common_actions_copy_link()}</span>
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Item
        onSelect={() => window.open(item.url, "_blank", "noopener,noreferrer")}
      >
        <ExternalLink class="mr-2 size-4" />
        <span>{m.public_links_row_open_page()}</span>
      </DropdownContextMenu.Item>
      {#if item.sourceHref !== null}
        {@const sourceHref = item.sourceHref}
        <DropdownContextMenu.Item onSelect={() => void goto(sourceHref)}>
          <ArrowRight class="mr-2 size-4" />
          <span>{m.public_links_row_open_source()}</span>
        </DropdownContextMenu.Item>
      {/if}
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Item destructive onSelect={() => onStop(item)}>
        <Link2Off class="mr-2 size-4" />
        <span>{m.public_links_dialog_stop()}</span>
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</div>
