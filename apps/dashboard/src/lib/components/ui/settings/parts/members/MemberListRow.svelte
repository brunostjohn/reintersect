<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MemberRowRemoval, MemberRowUser, MemberStatusSource } from "./types";
  import Copy from "@lucide/svelte/icons/copy";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import UserMinus from "@lucide/svelte/icons/user-minus";
  import UserPen from "@lucide/svelte/icons/user-pen";
  import { QUALIFIER_CHIP_CLASS } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    Button,
    cn,
    copyTextToClipboard,
    DropdownContextMenu,
    useActionFeedback,
  } from "@reintersect/ui";
  import { Check, Ellipsis, LoaderCircle, X } from "lucide";
  import { MorphIcon } from "morphicons/svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";
  import CustomStatus from "$lib/components/memberStatus/CustomStatus.svelte";
  import EmailCell from "$lib/components/teams/membersTable/EmailCell.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";

  interface Props {
    memberId: string;
    user: MemberRowUser;
    subtitle?: string | null;
    status?: MemberStatusSource | null;
    isMe: boolean;
    roleLabel: string;
    divided: boolean;
    error?: string;
    removal?: MemberRowRemoval;
    roleControl?: Snippet;
    onopen?: () => void;
  }

  const {
    memberId,
    user,
    subtitle,
    status,
    isMe,
    roleLabel,
    divided,
    error,
    removal,
    roleControl,
    onopen,
  }: Props = $props();

  const MENU_ICONS = { idle: Ellipsis, running: LoaderCircle, completed: Check, failed: X };

  const memberStatus = useMemberStatus(() => status);
  const feedback = useActionFeedback(() =>
    copyFeedbackOptions({
      label: m.settings_workspace_member_row_copy_email(),
      errorToast: m.settings_workspace_member_row_copy_email_failed(),
    }),
  );

  const name = $derived(userDisplayName(user));
  const firstName = $derived(user.firstName?.trim() || name);

  const copyEmail = () => {
    if (feedback.running) return;

    void feedback.run(() => copyTextToClipboard(user.email)).catch(() => undefined);
  };
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
<div
  role="listitem"
  class={cn("@container/member-row", divided && "border-t border-border/70")}
  data-member-row={memberId}
>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <div class="relative flex items-center gap-3 px-4 py-3 @sm:px-5">
        {#if onopen}
          <button
            type="button"
            class="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @[24rem]/member-row:hidden"
            aria-label={m.settings_workspace_members_view_details({ name })}
            onclick={onopen}
          ></button>
        {/if}

        <AvatarWrapper sizes="32px" {memberId} {user} class="size-8 shrink-0" presence />

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="flex min-w-0 items-center gap-1.5">
            <span class="min-w-0 truncate text-sm font-medium">{name}</span>
            {#if isMe}
              <span class={cn(QUALIFIER_CHIP_CLASS, "shrink-0")}>{m.common_labels_you()}</span>
            {/if}
            {#if memberStatus.displayed}
              <CustomStatus
                status={memberStatus.displayed}
                showText
                textClass="hidden @[20rem]/member-row:inline"
                class="min-w-0 shrink-[999] text-[13px] text-muted-foreground"
              />
            {/if}
          </p>
          <p
            class="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted-foreground"
          >
            <span class="shrink-0 whitespace-nowrap @[24rem]/member-row:hidden">{roleLabel}</span>
            <span class="shrink-0 @[24rem]/member-row:hidden" aria-hidden="true">·</span>
            {#if subtitle}
              <span class="hidden min-w-0 shrink-[2] truncate @[24rem]/member-row:inline">
                {subtitle}
              </span>
              <span class="hidden shrink-0 @[24rem]/member-row:inline" aria-hidden="true">·</span>
            {/if}
            <EmailCell
              email={user.email}
              class="relative w-auto min-w-0 text-[13px] text-muted-foreground"
            />
          </p>
          {#if error}
            <p role="alert" class="text-[13px] text-destructive">{error}</p>
          {/if}
        </div>

        <div class="relative hidden w-28 shrink-0 justify-end @[24rem]/member-row:flex">
          {#if roleControl}
            {@render roleControl()}
          {:else}
            <span class="px-2.5 text-[13px] text-muted-foreground">{roleLabel}</span>
          {/if}
        </div>

        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="relative size-8 shrink-0 text-muted-foreground"
              aria-label={m.common_a11y_actions_for({ name })}
              aria-busy={feedback.status === "running" || undefined}
            >
              <MorphIcon
                icon={MENU_ICONS[feedback.status]}
                spring="snappy"
                reducedMotion="user"
                class={cn(
                  "size-4 transition-colors",
                  feedback.status === "running" && "animate-spin",
                  feedback.status === "completed" && "text-green-600 dark:text-green-400",
                  feedback.status === "failed" && "text-destructive",
                )}
              />
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>
        <span class="sr-only" role="status">
          {feedback.status === "completed" ? m.common_status_copied() : ""}
        </span>
      </div>
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={name}>
      {#if isMe}
        <DropdownContextMenu.Item onSelect={() => gotoWithinSettings(resolve("/settings/profile"))}>
          <UserPen class="mr-2 size-4" />
          <span>{m.settings_workspace_member_row_edit_profile()}</span>
        </DropdownContextMenu.Item>
      {:else}
        <DropdownContextMenu.Item onSelect={() => void goto(resolve(`/people/${memberId}`))}>
          <MessageSquare class="mr-2 size-4" />
          <span>{m.settings_workspace_member_row_message({ name: firstName })}</span>
        </DropdownContextMenu.Item>
      {/if}
      <DropdownContextMenu.Item onSelect={copyEmail}>
        <Copy class="mr-2 size-4" />
        <span>{m.settings_workspace_member_row_copy_email()}</span>
      </DropdownContextMenu.Item>
      {#if removal}
        <DropdownContextMenu.Separator />
        <DropdownContextMenu.Item destructive deferSelectUntilClosed onSelect={removal.onremove}>
          <UserMinus class="mr-2 size-4" />
          <span>{removal.label}</span>
        </DropdownContextMenu.Item>
      {/if}
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</div>
