<script lang="ts">
  import type { SlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import type { SlackImportRow } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import {
    CIRCLES_CREATE_FAILED_HINT,
    importFailureLine,
    RETRY_RECONNECT_LINE,
    START_OVER_CTA,
  } from "$lib/components/slackImport/copy";

  interface Props {
    row: Pick<SlackImportRow, "id" | "source" | "failureCode">;
    actions: SlackImportActions;
    onBack: () => void;
  }

  const { row, actions, onBack }: Props = $props();

  const needsReconnect = $derived(
    Option.exists(actions.retryNeedsReconnect, (importId) => importId === row.id),
  );
  const returnTo = $derived(
    page.url.searchParams.get("from") === "settings"
      ? `${resolve("/onboarding/slack")}?from=settings`
      : resolve("/onboarding/slack"),
  );

  const retry = () => actions.retry(row.id);

  const restart = () => actions.restart(row.id, { method: row.source, returnTo });
</script>

<div
  class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5"
  role="alert"
  data-circles-creation-failed
>
  <p class="text-pretty text-[13px] leading-5">
    {importFailureLine({ stage: "circles", code: row.failureCode })}
  </p>
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {needsReconnect ? RETRY_RECONNECT_LINE : CIRCLES_CREATE_FAILED_HINT}
  </p>
</div>

<StepActions
  primaryLabel={needsReconnect ? START_OVER_CTA : m.common_actions_try_again()}
  onPrimary={needsReconnect ? restart : retry}
  primaryLoading={actions.isPending(needsReconnect ? "restart" : "retry")}
  skippable
  skipLabel={m.common_actions_back()}
  onSkip={onBack}
/>
