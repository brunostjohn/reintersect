<script lang="ts">
  import type { AppInvocationRow } from "./types";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import {
    IntegrationAppMark,
    MaybeStaticContent,
    READ_ONLY_COMPACT_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { Button, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { appIconSources } from "$lib/components/apps/appIcon";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import AppInvocationNotice from "./AppInvocationNotice.svelte";
  import {
    failureDetail,
    invocationBlockAttrs,
    invocationLabel,
    privateDocumentOf,
  } from "./appInvocationText";
  import { invocationNoticeOf } from "./invocationPresentation";

  interface Props {
    invocation: AppInvocationRow;
    onShare: () => void;
    onDismiss: () => void;
    onRunAgain?: () => void;
    sharing?: boolean;
    class?: string;
  }

  const {
    invocation,
    onShare,
    onDismiss,
    onRunAgain,
    sharing = false,
    class: className,
  }: Props = $props();

  const installed = useIntegrationInstalledApps();

  const app = $derived({
    name: invocation.app?.name ?? "",
    ...appIconSources(invocation.app ?? {}),
  });
  const failed = $derived(invocation.status === "Failed");
  const document = $derived(Option.getOrUndefined(privateDocumentOf(invocation.privateContent)));
  const block = $derived(invocation.blocks?.[0]);
  const notice = $derived(Option.getOrUndefined(invocationNoticeOf(invocation.notice)));
  const detail = $derived(failureDetail(invocation, app.name));
  const label = $derived(
    invocationLabel({
      kind: invocation.kind,
      name: invocation.name,
      label: invocation.label,
      app: installed?.byInstallId(invocation.installId) ?? Option.none(),
    }),
  );
  const title = $derived(m.app_invocations_failed_title({ app: app.name, command: label }));
  const announcement = $derived(
    failed ? title : m.app_invocations_private_card_label({ app: app.name }),
  );
</script>

<section
  aria-label={announcement}
  class={cn("flex min-w-0 max-w-xl flex-col gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5", className)}
  data-app-private-answer={invocation.id}
>
  <div class="flex min-w-0 items-center gap-2">
    <IntegrationAppMark {app} size="label" />
    <p
      class={cn("min-w-0 flex-1 truncate text-[13px] font-medium leading-5", failed ? "text-foreground" : "text-foreground/80")}
    >
      {failed ? title : app.name}
    </p>
    <span class="sr-only" role="status">{announcement}</span>
    <p
      class="flex shrink-0 items-center gap-1 text-[11px] font-medium leading-4 text-muted-foreground"
    >
      <EyeOff class="size-3" aria-hidden="true" />
      {m.app_invocations_private_label()}
    </p>
  </div>

  {#if failed}
    {#if detail}
      <p class="text-[13px] leading-5 text-muted-foreground">{detail}</p>
    {/if}
  {:else}
    {#if notice}
      <AppInvocationNotice {notice} />
    {/if}
    {#if document}
      <MaybeStaticContent
        content={document}
        memoKey={invocation.id}
        type="comments"
        config={READ_ONLY_COMPACT_CONFIG}
        imageColumn={REPLY_IMAGE_COLUMN}
        class="text-sm"
      />
    {/if}
    {#if block}
      <IntegrationBlockNode attrs={invocationBlockAttrs(block, app.name)} />
    {/if}
  {/if}

  <div class="flex items-center justify-end gap-1">
    <Button
      variant="ghost"
      class="h-8 px-3 text-[13px] text-muted-foreground hover:text-foreground"
      onclick={onDismiss}
    >
      {m.common_actions_dismiss()}
    </Button>
    {#if failed}
      {#if onRunAgain}
        <Button class="h-8 px-3 text-[13px]" onclick={onRunAgain}>
          {m.app_invocations_run_again()}
        </Button>
      {/if}
    {:else}
      <Button class="h-8 px-3 text-[13px]" disabled={sharing} onclick={onShare}>
        {m.app_invocations_share()}
      </Button>
    {/if}
  </div>
</section>
