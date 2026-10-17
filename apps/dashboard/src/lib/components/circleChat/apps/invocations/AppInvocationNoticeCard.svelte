<script lang="ts">
  import type { AppInvocationRow, AppInvocationNotice as Notice } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { IntegrationAppMark } from "@reintersect/tiptap-svelte";
  import { Button, cn } from "@reintersect/ui";
  import { appIconSources } from "$lib/components/apps/appIcon";
  import AppInvocationNotice from "./AppInvocationNotice.svelte";

  interface Props {
    invocation: AppInvocationRow;
    notice: Notice;
    mark?: boolean;
    onDismiss?: () => void;
    onRunAgain?: () => void;
    class?: string;
  }

  const {
    invocation,
    notice,
    mark = true,
    onDismiss,
    onRunAgain,
    class: className,
  }: Props = $props();

  const app = $derived({
    name: invocation.app?.name ?? "",
    ...appIconSources(invocation.app ?? {}),
  });
  const actionable = $derived(onDismiss !== undefined || onRunAgain !== undefined);
</script>

<section
  aria-label={m.app_invocations_notice_card_label({ app: app.name })}
  class={cn(
    "flex min-w-0 max-w-xl items-center gap-2 rounded-xl border border-border/70 bg-muted/40 py-1 pl-3",
    actionable ? "pr-1" : "pr-3",
    className,
  )}
  data-app-invocation-notice-card={invocation.id}
>
  {#if mark}
    <IntegrationAppMark {app} size="label" />
  {/if}
  <AppInvocationNotice {notice} class="flex-1 py-1" />
  <span class="sr-only" role="status">
    {m.app_invocations_notice_announcement({ app: app.name, text: notice.text })}
  </span>
  {#if onDismiss}
    <Button
      variant="ghost"
      class="h-7 shrink-0 px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
      onclick={onDismiss}
    >
      {m.common_actions_dismiss()}
    </Button>
  {/if}
  {#if onRunAgain}
    <Button class="h-7 shrink-0 px-2.5 text-[13px]" onclick={onRunAgain}>
      {m.app_invocations_run_again()}
    </Button>
  {/if}
</section>
