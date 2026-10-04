<script lang="ts">
  import type { ChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import {
    CIRCLES_CREATE_FAILED_HINT,
    importFailureLine,
    RETRY_RECONNECT_LINES,
    START_OVER_CTA,
  } from "$lib/components/chatImport/failureCopy";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { IMPORT_WIZARD_PATHS } from "$lib/components/onboarding/steps";

  interface Props {
    row: Pick<ChatImportRow, "id" | "provider" | "source" | "failureCode">;
    actions: ChatImportActions;
    onBack: () => void;
  }

  const { row, actions, onBack }: Props = $props();

  const needsReconnect = $derived(
    Option.exists(actions.retryNeedsReconnect, (importId) => importId === row.id),
  );
  const reconnectsBot = $derived(needsReconnect && row.provider === "discord");
  const settingsSearch = $derived(
    page.url.searchParams.get("from") === "settings" ? "?from=settings" : "",
  );

  const retry = () => actions.retry(row.id);

  const restart = () =>
    actions.restart(row.id, {
      provider: row.provider,
      method: row.source,
      returnTo: `${resolve(IMPORT_WIZARD_PATHS[row.provider])}${settingsSearch}`,
    });

  const reconnect = () =>
    actions.reconnectDiscord(row.id, `${resolve(IMPORT_WIZARD_PATHS.discord)}${settingsSearch}`);

  const hint = $derived.by(() => {
    if (reconnectsBot) return m.chat_import_reconnect_bot_hint();

    return needsReconnect ? RETRY_RECONNECT_LINES.slack : CIRCLES_CREATE_FAILED_HINT;
  });
  const recovery = $derived.by(() => {
    if (reconnectsBot) {
      return {
        label: m.chat_import_reconnect_cta_discord(),
        run: reconnect,
        pending: actions.isDiscordPending("reconnectDiscord"),
      };
    }
    if (needsReconnect) {
      return { label: START_OVER_CTA, run: restart, pending: actions.isPending("restart") };
    }

    return { label: m.common_actions_try_again(), run: retry, pending: actions.isPending("retry") };
  });
</script>

<div
  class="flex flex-col gap-1 rounded-xl border border-border/70 px-4 py-4 sm:px-5"
  role="alert"
  data-circles-creation-failed
>
  <p class="text-pretty text-[13px] leading-5">
    {importFailureLine({ stage: "circles", code: row.failureCode, provider: row.provider })}
  </p>
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{hint}</p>
</div>

<StepActions
  primaryLabel={recovery.label}
  onPrimary={recovery.run}
  primaryLoading={recovery.pending}
  skippable
  skipLabel={m.common_actions_back()}
  onSkip={onBack}
/>
