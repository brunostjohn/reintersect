<script lang="ts">
  import type { AppBuilderToolPart } from "./types";
  import BanIcon from "@lucide/svelte/icons/ban";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import CodeXmlIcon from "@lucide/svelte/icons/code-xml";
  import FlaskConicalIcon from "@lucide/svelte/icons/flask-conical";
  import GitCommitIcon from "@lucide/svelte/icons/git-commit-horizontal";
  import SendIcon from "@lucide/svelte/icons/send";
  import ShieldQuestionIcon from "@lucide/svelte/icons/shield-question";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { Shimmer } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import AppPreviewCard from "./AppPreviewCard.svelte";
  import AppPublishRequest from "./AppPublishRequest.svelte";
  import AppTryApproval from "./AppTryApproval.svelte";
  import AppTryBlockPreview from "./AppTryBlockPreview.svelte";
  import {
    appBuilderActivityOf,
    playgroundHref,
    proposalOf,
    readyPreviewOf,
  } from "./appBuilderParts";
  import { useTryApproval } from "./tryApproval.svelte";
  import { tryApprovalActivity, tryBlockOf } from "./tryPreviewParts";

  interface Props {
    part: AppBuilderToolPart;
    isLast: boolean;
    shimmer: boolean;
    conversationId: string;
  }

  const { part, isLast, shimmer, conversationId }: Props = $props();

  const approval = useTryApproval({ conversationId: () => conversationId, part: () => part });

  const pending = $derived(approval.pending);
  const activity = $derived(
    pending === undefined ? appBuilderActivityOf(part) : tryApprovalActivity(part, pending.status),
  );
  const preview = $derived(Option.getOrUndefined(readyPreviewOf(part)));
  const proposal = $derived(Option.getOrUndefined(proposalOf(part)));
  const tryBlock = $derived(Option.getOrUndefined(tryBlockOf(part)));
  const appId = $derived(preview?.appId ?? proposal?.appId);
  const hasCard = $derived(
    preview !== undefined ||
      proposal !== undefined ||
      pending !== undefined ||
      tryBlock !== undefined,
  );

  const ownApps = useZeroQuery(() => (appId === undefined ? undefined : queries.apps.mine({})));
  const iconAssetId = $derived(
    Option.getOrUndefined(Array.findFirst(ownApps.current ?? [], ({ id }) => id === appId))
      ?.iconAssetId ?? null,
  );
</script>

{#snippet card()}
  {#if preview}
    <AppPreviewCard
      app={{ appId: preview.appId, name: preview.appName, iconAssetId }}
      versionNumber={preview.versionNumber}
      playgroundHref={playgroundHref(preview)}
    />
  {:else if proposal}
    <AppPublishRequest {proposal} {iconAssetId} />
  {:else if pending}
    <AppTryApproval {pending} row={approval.row} nowMs={approval.nowMs} />
  {:else if tryBlock}
    <AppTryBlockPreview attrs={tryBlock} />
  {/if}
{/snippet}

<ChainStep {isLast} trailing={hasCard ? card : undefined}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    {#if activity.icon === "preview"}
      <CodeXmlIcon class="size-4" />
    {:else if activity.icon === "try"}
      <FlaskConicalIcon class="size-4" />
    {:else if activity.icon === "publish"}
      <SendIcon class="size-4" />
    {:else if activity.icon === "repository"}
      <GitCommitIcon class="size-4" />
    {:else if activity.icon === "approval"}
      <ShieldQuestionIcon class="text-foreground size-4" />
    {:else if activity.icon === "denied"}
      <BanIcon class="size-4" />
    {:else if activity.icon === "expired"}
      <Clock3Icon class="size-4" />
    {:else}
      <TriangleAlertIcon class="text-destructive size-4" />
    {/if}
  </span>
  <span class="flex min-w-0 items-baseline leading-5">
    <Shimmer
      as="span"
      active={shimmer}
      class="line-clamp-2 min-w-0 text-sm leading-5 break-words tabular-nums"
    >
      {activity.label}
    </Shimmer>
  </span>
</ChainStep>
