<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import type { AppStreamRowActions, AppStreamSettingsRowData } from "./types";
  import Ban from "@lucide/svelte/icons/ban";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, Timestamp } from "@reintersect/ui";
  import { appStreamActivity } from "@reintersect/zero/helpers";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import { appStreamFailureLabel, isAppStreamFailing } from "./appStreamFailure";
  import { useCopyAppStreamUrl } from "./useCopyAppStreamUrl.svelte";

  interface Props extends AppStreamRowActions {
    slug: string;
    stream: AppStreamSettingsRowData;
  }

  const { slug, stream, onedit, onregenerate, onrevoke }: Props = $props();

  const GLYPH_AVATAR: AppAvatar = { kind: "glyph" };

  const copyUrl = useCopyAppStreamUrl(() => slug);
  const identity = $derived(
    actorIdentity({ id: stream.id, kind: "app", appStream: stream }, { fallbackId: stream.id }),
  );
  const avatar = $derived(identity.kind === "app" ? identity.avatar : GLYPH_AVATAR);
  const revoked = $derived(stream.revokedAt !== null);
  const lastEventAt = $derived(appStreamActivity(stream).lastEventAt);
  const failing = $derived(
    isAppStreamFailing({ lastEventAt, lastFailureAt: stream.lastFailureAt }),
  );
  const status = $derived.by(() => {
    if (revoked) return { label: m.common_status_revoked(), dot: "bg-destructive" };
    if (failing) return { label: m.settings_circle_apps_status_failing(), dot: "bg-amber-500" };

    return { label: m.settings_circle_apps_status_active(), dot: "bg-emerald-500" };
  });
</script>

{#snippet meta(className: string)}
  <p class={className}>
    <span>
      {stream.delivery === "instant"
        ? m.settings_circle_apps_delivery_instant()
        : m.settings_circle_apps_delivery_digest()}
    </span>
    {#if !failing}
      <span aria-hidden="true">·</span>
      {#if lastEventAt === null}
        <span>{m.settings_circle_apps_no_events()}</span>
      {:else}
        <Timestamp
          time={lastEventAt}
          format="compact"
          size="xs"
          tooltipPrefix={m.settings_circle_apps_last_event_tooltip()}
          class="text-[13px] tabular-nums text-muted-foreground"
        />
      {/if}
    {/if}
  </p>
{/snippet}

{#snippet chip(className: string)}
  <span
    class={cn(
      "shrink-0 items-center gap-1.5 rounded-full border bg-background/40 px-2.5 py-0.5 text-xs font-medium",
      className,
    )}
  >
    <span class={["size-2 rounded-full", status.dot]}></span>
    {status.label}
  </span>
{/snippet}

<li class="@container">
  <div class="flex items-center gap-3 px-4 py-3 sm:px-5">
    <AppStreamAvatar {avatar} class={cn("size-8 shrink-0", revoked && "opacity-60")} />

    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <div class="flex min-w-0 items-baseline gap-x-3">
        <p class="truncate text-sm font-medium">{stream.name}</p>
        {@render meta("hidden shrink-0 items-center gap-x-1 whitespace-nowrap text-[13px] text-muted-foreground @sm:flex")}
      </div>
      {@render meta("flex min-w-0 items-center gap-x-1 whitespace-nowrap text-[13px] text-muted-foreground @sm:hidden")}
      {#if failing && stream.lastFailureAt !== null}
        <p
          class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-amber-600 dark:text-amber-400"
        >
          <span>{m.settings_circle_apps_last_event_failed()}</span>
          {#if stream.lastFailureReason !== null}
            <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden="true">·</span>
              {appStreamFailureLabel(stream.lastFailureReason)}
            </span>
          {/if}
          <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <Timestamp
              time={stream.lastFailureAt}
              format="compact"
              size="xs"
              tooltipPrefix={m.settings_circle_apps_failed_at_tooltip()}
              class="text-[13px] tabular-nums text-amber-600 dark:text-amber-400"
            />
          </span>
        </p>
      {/if}
      {@render chip("mt-1 inline-flex self-start @sm:hidden")}
    </div>

    {@render chip("hidden @sm:inline-flex")}

    <Dropdown.Root>
      <Dropdown.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="size-8 shrink-0 text-muted-foreground"
            aria-label={m.common_a11y_actions_for({ name: stream.name })}
          >
            <Ellipsis class="size-4" />
          </Button>
        {/snippet}
      </Dropdown.Trigger>
      <Dropdown.Content align="end">
        <Dropdown.Item
          disabled={revoked || copyUrl.isPending}
          onSelect={() => copyUrl.copy(stream.id)}
        >
          <Link class="mr-2 size-4" />
          {m.settings_circle_apps_copy_url()}
        </Dropdown.Item>
        <Dropdown.Item onSelect={() => onedit?.(stream)}>
          <Pencil class="mr-2 size-4" />
          {m.common_actions_edit()}
        </Dropdown.Item>
        <Dropdown.Item disabled={revoked} onSelect={() => onregenerate?.(stream)}>
          <RefreshCw class="mr-2 size-4" />
          {m.settings_circle_apps_regenerate_url()}
        </Dropdown.Item>
        <Dropdown.Separator />
        <Dropdown.Item
          disabled={revoked}
          class="text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400"
          onSelect={() => onrevoke?.(stream)}
        >
          <Ban class="mr-2 size-4" />
          {m.settings_circle_apps_revoke()}
        </Dropdown.Item>
      </Dropdown.Content>
    </Dropdown.Root>
  </div>
</li>
