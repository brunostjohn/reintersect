<script lang="ts">
  import type { CliDeviceRequest, CliPanelStage } from "./types";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    request: CliDeviceRequest;
    stage: CliPanelStage;
  }

  const { request, stage }: Props = $props();

  const AGE_REFRESH_MS = 15_000;

  const expiryFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

  let nowMs = $state(Date.now());

  const spokenCode = $derived(
    request.userCode
      .replace(/[^A-Z]/gu, "")
      .split("")
      .join(" "),
  );

  const ageMinutes = $derived(
    Math.max(0, Math.floor((nowMs - request.requestedAt.getTime()) / 60_000)),
  );

  $effect(() => {
    if (stage !== "pending") return;

    const timer = setInterval(() => {
      nowMs = Date.now();
    }, AGE_REFRESH_MS);

    return () => clearInterval(timer);
  });
</script>

<div class="overflow-hidden rounded-xl border border-border/70 bg-muted/40">
  <p
    class="px-4 py-7 text-center font-mono text-3xl font-semibold tracking-[0.18em] text-foreground sm:text-4xl"
  >
    <span class="sr-only">{m.apps_cli_code_spoken({ letters: spokenCode })}</span>
    <span class="-mr-[0.18em]" aria-hidden="true">{request.userCode}</span>
  </p>
  <dl
    class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 border-t border-border/70 bg-background px-4 py-3 text-[13px]"
  >
    {#if stage !== "denied"}
      <dt class="text-muted-foreground">{m.apps_cli_workspace_label()}</dt>
      <dd class="break-words text-foreground">{request.workspaceName}</dd>
    {/if}
    <dt class="text-muted-foreground">{m.apps_cli_computer_label()}</dt>
    <dd class="flex min-w-0 flex-col gap-0.5">
      <span class="break-all font-mono text-foreground">{request.host}</span>
      <span class="text-pretty text-muted-foreground">{m.apps_cli_computer_unverified()}</span>
    </dd>
    {#if stage === "pending"}
      <dt class="text-muted-foreground">{m.apps_cli_requested_label()}</dt>
      <dd class="tabular-nums text-foreground">
        {ageMinutes === 0
          ? m.apps_cli_requested_just_now()
          : m.apps_cli_requested_minutes_ago({ count: ageMinutes })}
      </dd>
      <dt class="text-muted-foreground">{m.apps_cli_expires_label()}</dt>
      <dd class="tabular-nums text-foreground">{expiryFormat.format(request.expiresAt)}</dd>
    {/if}
  </dl>
</div>
