<script lang="ts">
  import type { AppInvocationRow, AppInvokedBy } from "./types";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { Button, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import ChatTimestamp from "$lib/components/circleChat/chat/ChatTimestamp.svelte";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import AppInvocationNoticeCard from "./AppInvocationNoticeCard.svelte";
  import AppInvokedLine from "./AppInvokedLine.svelte";
  import AppThinking from "./AppThinking.svelte";
  import { useAnswerWait } from "./answerWait.svelte";
  import {
    invocationBlockAttrs,
    invocationLabel,
    privateDocumentOf,
    thinkingText,
  } from "./appInvocationText";
  import { invocationMessageBody } from "./invocationPresentation";
  import { invocationAppIdentity } from "./invokedBy";

  interface Props {
    invocation: AppInvocationRow;
    invokedBy: AppInvokedBy;
    inline?: boolean;
    sharing?: boolean;
    onShare?: () => void;
    onDismiss?: () => void;
    onRunAgain?: () => void;
  }

  const {
    invocation,
    invokedBy,
    inline = false,
    sharing = false,
    onShare,
    onDismiss,
    onRunAgain,
  }: Props = $props();

  const installed = useIntegrationInstalledApps();
  const wait = useAnswerWait(() => invocation.createdAt);

  const identity = $derived(invocationAppIdentity(invocation));
  const appName = $derived(identity.name ?? "");
  const label = $derived(
    invocationLabel({
      kind: invocation.kind,
      name: invocation.name,
      label: invocation.label,
      app: installed?.byInstallId(invocation.installId) ?? Option.none(),
    }),
  );
  const body = $derived(invocationMessageBody({ invocation, app: appName, label }));
  const waited = $derived(
    invocation.status === "Running" && invokedBy.invoker.isViewer && wait.waited,
  );
  const document = $derived(Option.getOrUndefined(privateDocumentOf(invocation.privateContent)));
  const block = $derived(invocation.blocks?.[0]);
</script>

<div
  class="relative isolate"
  data-app-invocation-message={invocation.id}
  data-app-invocation-body={body.kind}
>
  <div class="block px-4 pb-0.5 pt-2">
    <AppInvokedLine {invokedBy} class={inline ? "lg:pr-52" : undefined} />

    <div class="flex gap-3">
      <div class="relative w-8 shrink-0">
        <ActorAvatar {identity} sizes="32px" class="size-8" />
      </div>

      <div class="min-w-0 flex-1">
        <div class={cn("flex min-w-0 items-center gap-2", inline && "lg:pr-48")}>
          <p class="truncate text-sm font-semibold leading-5">{appName}</p>
          <ActorChip {identity} size="row" />
          <ChatTimestamp time={invocation.createdAt} live class="shrink-0" />
        </div>

        {#if body.kind === "thinking"}
          <p role="status" class="min-w-0 text-sm leading-[1.5]">
            <AppThinking text={thinkingText(appName, waited)} />
          </p>
        {:else if body.kind === "failed"}
          <AppInvocationNoticeCard
            {invocation}
            notice={body.notice}
            mark={false}
            {onDismiss}
            {onRunAgain}
            class="mt-1"
          />
        {:else if body.kind === "notice"}
          <AppInvocationNoticeCard
            {invocation}
            notice={body.notice}
            mark={false}
            {onDismiss}
            class="mt-1"
          />
        {:else}
          <span class="sr-only" role="status">
            {m.app_invocations_private_card_label({ app: appName })}
          </span>
          {#if body.notice}
            <AppInvocationNoticeCard
              {invocation}
              notice={body.notice}
              mark={false}
              class="mb-1.5 mt-1"
            />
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
            <div class="mt-1.5 max-w-xl">
              <IntegrationBlockNode attrs={invocationBlockAttrs(block, appName)} />
            </div>
          {/if}
          {#if onShare}
            <div class="mt-1.5">
              <Button class="h-7 px-2.5 text-[13px]" disabled={sharing} onclick={onShare}>
                {m.app_invocations_share()}
              </Button>
            </div>
          {/if}
          <p
            class="mt-1 flex min-w-0 items-center gap-1.5 text-xs leading-5 text-muted-foreground"
            data-app-private-footer=""
          >
            <EyeOff class="size-3.5 shrink-0" aria-hidden="true" />
            <span class="min-w-0 truncate">{m.app_invocations_private_label()}</span>
            {#if onDismiss}
              <span aria-hidden="true">·</span>
              <button
                type="button"
                class="shrink-0 rounded-sm font-medium text-foreground/80 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onclick={onDismiss}
              >
                {m.common_actions_dismiss()}
              </button>
            {/if}
          </p>
        {/if}
      </div>
    </div>
  </div>
</div>
