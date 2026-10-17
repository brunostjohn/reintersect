<script lang="ts">
  import type { AppInvocationRow } from "./types";
  import { IntegrationAppMark } from "@reintersect/tiptap-svelte";
  import { cn, Shimmer } from "@reintersect/ui";
  import { appIconSources } from "$lib/components/apps/appIcon";
  import { useAnswerWait } from "./answerWait.svelte";
  import { lineText } from "./appInvocationText";

  interface Props {
    invocation: AppInvocationRow;
    class?: string;
  }

  const { invocation, class: className }: Props = $props();

  const wait = useAnswerWait(() => invocation.createdAt);

  const app = $derived({
    name: invocation.app?.name ?? "",
    ...appIconSources(invocation.app ?? {}),
  });
  const text = $derived(lineText({ invocation, app: app.name, waited: wait.waited }));
  const showsOptions = $derived(
    invocation.kind === "Command" &&
      invocation.status === "Running" &&
      !wait.waited &&
      Boolean(invocation.optionsSummary),
  );
</script>

<div
  role="status"
  class={cn("flex min-w-0 items-center gap-2 text-[13px] leading-5", className)}
  data-app-invocation-line={invocation.id}
>
  <IntegrationAppMark {app} size="label" />
  <Shimmer as="span" phase="global" class="min-w-0 truncate text-muted-foreground">{text}</Shimmer>
  {#if showsOptions}
    <span class="min-w-0 truncate font-mono text-xs text-muted-foreground/80">
      {invocation.optionsSummary}
    </span>
  {/if}
</div>
