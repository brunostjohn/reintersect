<script lang="ts">
  import type { AppDomain } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Clock from "@lucide/svelte/icons/clock";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { domainChallenge } from "./appInputs";
  import { formatAppDate, formatAppDateTime } from "./appLabels";
  import CopyValue from "./CopyValue.svelte";

  interface Props {
    appId: string;
    domain: AppDomain;
    readOnly: boolean;
    onRemove: (domain: AppDomain) => void;
  }

  const { appId, domain, readOnly, onRemove }: Props = $props();

  const verified = $derived(domain.verifiedAt != null);
  const challenge = $derived(domainChallenge({ domain: domain.domain, token: domain.token }));

  const verify = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.VerifyAppDomain({ appId, domainId: domain.id });
      }),
    }),
  );

  const outcome = $derived.by(() => {
    if (verify.isError) return appsFailureLine(verify.error, m.apps_domains_verify_failed());
    if (verify.isSuccess && verify.data.verifiedAt === null) return m.apps_domains_not_found_yet();

    return null;
  });
</script>

<li class="px-4 py-4 sm:px-5">
  <div class="flex items-center gap-3">
    <span class="flex h-[1lh] shrink-0 items-center self-start text-[13px]">
      {#if verified}
        <CircleCheck class="size-4 text-muted-foreground" aria-hidden="true" />
      {:else}
        <Clock class="size-4 text-muted-foreground" aria-hidden="true" />
      {/if}
    </span>
    <div class="min-w-0 flex-1">
      <p class="truncate font-mono text-[13px] font-medium">{domain.domain}</p>
      <p class="mt-0.5 text-xs text-muted-foreground">
        {#if domain.verifiedAt != null}
          {m.apps_domains_verified_on({ date: formatAppDate(domain.verifiedAt) })}
        {:else if domain.lastCheckedAt != null}
          {m.apps_domains_pending_checked({ time: formatAppDateTime(domain.lastCheckedAt) })}
        {:else}
          {m.apps_domains_pending()}
        {/if}
      </p>
    </div>
    {#if !readOnly}
      {#if !verified}
        <Button
          variant="outline"
          class="h-8 shrink-0 rounded-full px-3 text-[13px]"
          disabled={verify.isPending}
          onclick={() => verify.mutate(undefined)}
        >
          {#if verify.isPending}
            <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
            {m.apps_domains_verifying()}
          {:else}
            {m.apps_domains_verify()}
          {/if}
        </Button>
      {/if}
      <Button
        size="icon"
        variant="ghost"
        class="size-8 shrink-0"
        aria-label={m.apps_domains_remove_label({ domain: domain.domain })}
        onclick={() => onRemove(domain)}
      >
        <Trash class="size-3.5" aria-hidden="true" />
      </Button>
    {/if}
  </div>

  {#if !verified}
    <div class="mt-3 space-y-3 pl-7">
      <p class="text-[13px] text-muted-foreground">{m.apps_domains_instructions()}</p>
      <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <CopyValue
          label={m.apps_domains_record_name()}
          value={challenge.name}
          copyLabel={m.apps_domains_copy_record_name()}
        />
        <CopyValue
          label={m.apps_domains_record_value()}
          value={challenge.value}
          copyLabel={m.apps_domains_copy_record_value()}
        />
      </div>
      {#if outcome}
        <p class="text-[13px] text-muted-foreground" role="status">{outcome}</p>
      {/if}
    </div>
  {/if}
</li>
