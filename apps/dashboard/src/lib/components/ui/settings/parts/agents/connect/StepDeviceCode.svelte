<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { DeviceSetupFlow } from "@reintersect/effect/schema";
  import Copy from "@lucide/svelte/icons/copy";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, copyTextToClipboard, useInterval } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createQuery } from "@tanstack/svelte-query";
  import { Duration, Effect, Match } from "effect";
  import ProviderDisplayName from "$lib/components/ui/settings/parts/agents/ProviderDisplayName.svelte";
  import { eq, ModelRPCClient } from "$lib/effect";
  import DeviceCodeBlock from "./DeviceCodeBlock.svelte";
  import DeviceFlowFooter from "./DeviceFlowFooter.svelte";

  interface Props {
    provider: ModelProvider;
    flow: DeviceSetupFlow;
    step: 1 | 2;
    onOpened: () => void;
    onConnected: () => void;
    onExpired: () => void;
    onFailure: (error: unknown) => void;
    onUseLinkInstead: () => void;
  }

  const {
    provider,
    flow,
    step,
    onOpened,
    onConnected,
    onExpired,
    onFailure,
    onUseLinkInstead,
  }: Props = $props();

  let copyBlocked = $state(false);
  let hasOpened = $state(false);
  let settled = $state(false);
  let now = $state(Date.now());

  const remaining = $derived(Math.max(0, flow.expiresAt - now));
  const isExpired = $derived(remaining === 0);

  useInterval(() => ({
    time: settled || isExpired ? Duration.infinity : Duration.seconds(1),
    autoStart: true,
    execute: () => (now = Date.now()),
  }));

  const countdown = $derived.by(() => {
    const totalSeconds = Math.floor(remaining / 1000);

    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
  });

  const isWaiting = $derived(step === 2 || hasOpened);

  const pollQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["model-provider", "device-auth", provider, flow.userCode],
      refetchInterval: settled ? false : Duration.toMillis(Duration.seconds(flow.intervalSeconds)),
      refetchIntervalInBackground: true,
      refetchOnWindowFocus: true,
      enabled: !settled,
      gcTime: 0,
      staleTime: 0,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ModelRPCClient;

        return yield* client.PollDeviceAuth({ provider });
      }),
    }),
  );

  const outcome = $derived.by(() => {
    if (pollQuery.error) return { _tag: "Failed" as const, error: pollQuery.error };

    const reported = Match.value(pollQuery.data).pipe(
      Match.when({ _tag: "Authorized" }, () => ({ _tag: "Authorized" as const })),
      Match.when({ _tag: "Expired" }, () => ({ _tag: "Expired" as const })),
      Match.orElse(() => null),
    );

    return reported ?? (isExpired ? { _tag: "Expired" as const } : null);
  });

  $effect(() => {
    if (!outcome || settled) return;

    settled = true;

    Match.value(outcome).pipe(
      Match.tag("Authorized", () => onConnected()),
      Match.tag("Expired", () => onExpired()),
      Match.tag("Failed", ({ error }) => onFailure(error)),
      Match.exhaustive,
    );
  });

  const openVerificationPage = () =>
    window.open(flow.verificationUrl, "_blank", "noopener,noreferrer");

  const copyAndOpen = () => {
    if (hasOpened || isExpired) return;

    void copyTextToClipboard(flow.userCode).catch((error) => {
      copyBlocked = true;
      captureException(error);
    });

    hasOpened = true;
    openVerificationPage();
    onOpened();
  };
</script>
<div class="space-y-4">
  {#if isWaiting}
    <div class="flex flex-col items-center gap-2 text-center" role="status">
      <LoaderCircle class="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-medium">Waiting for approval</p>
      <p class="max-w-[36ch] text-[13px] text-muted-foreground">
        Approve the connection in the <ProviderDisplayName {provider} textOnly /> tab we just
        opened.
      </p>
    </div>
  {:else}
    <p class="text-sm text-muted-foreground">You'll enter this code on the next page.</p>
  {/if}

  <DeviceCodeBlock code={flow.userCode} />

  {#if isWaiting}
    {#if copyBlocked}
      <p class="text-center text-[13px] text-destructive" role="alert">
        We couldn't reach your clipboard — select the code above and copy it yourself.
      </p>
    {/if}

    <p class="break-all text-center text-[13px] text-muted-foreground">
      Lost the tab?
      <button
        type="button"
        class="underline underline-offset-4 transition-colors hover:text-foreground"
        onclick={openVerificationPage}
      >
        Reopen the page
      </button>
      or visit <span class="select-all font-mono">{flow.verificationUrl}</span> on another device.
    </p>
  {:else}
    <Button
      class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700"
      onclick={copyAndOpen}
      disabled={isExpired}
    >
      <Copy class="size-4" />
      Copy code and continue
    </Button>
    <p class="break-all text-center text-[13px] text-muted-foreground">
      Or visit <span class="select-all font-mono">{flow.verificationUrl}</span> on another device.
    </p>
  {/if}

  <DeviceFlowFooter {isWaiting} {countdown} isChecking={pollQuery.isFetching} {onUseLinkInstead} />
</div>
