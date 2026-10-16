<script module lang="ts">
  const MAX_INLINE_ACTIONS = 4;
</script>

<script lang="ts">
  import type { IntegrationMessageActionItem } from "$lib/components/editor/adapters/integrationMessageActions";
  import Blocks from "@lucide/svelte/icons/blocks";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath, replyPath } from "@reintersect/effect/schema";
  import { IntegrationAppMark } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { useIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import { integrationMessageActionsOf } from "$lib/components/editor/adapters/integrationMessageActions";
  import { messageActionErrorToastOf } from "$lib/components/editor/adapters/integrationMessageActionToast";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    messageId: string;
    postId?: string;
    teamSlug?: string;
    replyParentId?: string | null;
    writable: boolean;
    onRun?: (action: IntegrationMessageActionItem) => void;
  }

  const { messageId, postId, teamSlug, replyParentId = null, writable, onRun }: Props = $props();

  const apps = useIntegrationInstalledApps();
  const runAction = useIntegrationMessageActionRunner();
  const circle = useZeroQuery(() =>
    teamSlug === undefined ? undefined : queries.circles.findBySlug({ teamSlug }),
  );

  const reachable = $derived(
    writable && (teamSlug === undefined || circle.current?.external === false),
  );
  const actions = $derived(
    reachable && runAction ? integrationMessageActionsOf(apps?.apps ?? []) : [],
  );
  const byApp = $derived(Object.values(Array.groupBy(actions, ({ installId }) => installId)));

  const openReply = (replyId: string) => {
    if (postId === undefined || teamSlug === undefined) return;

    void goto(replyPath({ postId, teamSlug, replyId, parentReplyId: replyParentId }), {
      noScroll: true,
      keepFocus: true,
    });
  };

  const runOnBoard = (action: IntegrationMessageActionItem) => {
    void runAction?.({
      installId: action.installId,
      actionId: action.actionId,
      target: { kind: messageId === postId ? "post" : "comment", id: messageId },
    }).then((result) => {
      const error = messageActionErrorToastOf(result, action.appName);

      if (Option.isSome(error)) {
        toast.error(error.value);

        return;
      }

      const replyId = result.outcome?.status === "completed" ? result.outcome.replyId : undefined;
      const viewing =
        postId !== undefined &&
        teamSlug !== undefined &&
        page.url.pathname === conversationPath({ postId, teamSlug });

      if (replyId && viewing) openReply(replyId);
    });
  };
</script>

{#snippet item(action: IntegrationMessageActionItem)}
  <DropdownContextMenu.Item
    closeOnSelect
    textValue={action.label}
    onSelect={() => (onRun ?? runOnBoard)(action)}
  >
    <span class="flex w-full min-w-0 items-center" data-app-action={action.key}>
      <IntegrationAppMark
        app={{ name: action.appName, iconUrl: action.iconUrl }}
        size="label"
        class="mr-2"
      />
      <span class="min-w-0 truncate">{action.label}</span>
      <span class="sr-only">{action.appName}</span>
    </span>
  </DropdownContextMenu.Item>
{/snippet}

{#if actions.length > MAX_INLINE_ACTIONS}
  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Sub mobileTitle={m.chat_app_actions_apps()}>
    <DropdownContextMenu.SubTrigger>
      <Blocks class="mr-2 size-4" />
      {m.chat_app_actions_apps()}
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent>
      {#each byApp as group, index (group[0].installId)}
        {#if index > 0}
          <DropdownContextMenu.Separator />
        {/if}
        <DropdownContextMenu.Group>
          <DropdownContextMenu.GroupHeading>{group[0].appName}</DropdownContextMenu.GroupHeading>
          {#each group as action (action.key)}
            {@render item(action)}
          {/each}
        </DropdownContextMenu.Group>
      {/each}
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>
{:else if actions.length > 0}
  <DropdownContextMenu.Separator />
  {#each actions as action (action.key)}
    {@render item(action)}
  {/each}
{/if}
