<script lang="ts">
  import type { connectIdentity } from "./connectIdentity";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema/permalinkUrls";
  import { cn } from "@reintersect/ui/utils";
  import ConnectedChip from "./ConnectedChip.svelte";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";
  import { CONNECT_CHIP_CLASS, CONNECT_CHIP_INTERACTIVE_CLASS } from "./connectChip";

  interface Props {
    slug: string;
    emoji: string;
    name: string;
    external: boolean;
    connection: ReturnType<typeof connectIdentity> | undefined;
    connectionSettled: boolean;
    manageHref?: string;
    onmanage?: (event: MouseEvent) => void;
    sectionLabel?: string | null;
    rosterCount?: number;
    compactConnection?: boolean;
    class?: string;
  }

  const {
    slug,
    emoji,
    name,
    external,
    connection,
    connectionSettled,
    manageHref,
    onmanage,
    sectionLabel,
    rosterCount,
    compactConnection = false,
    class: className,
  }: Props = $props();

  const TITLE_CLASS =
    "min-w-0 break-words text-[length:var(--circle-title-size)] font-semibold leading-7 tracking-[-0.02em] text-foreground sm:truncate";
  const TITLE_ROW_CENTRE_CLASS = "translate-y-[calc((var(--circle-title-size)_-_1em)*0.09)]";
  const CONNECTION_LINE_CENTRE_CLASS =
    "sm:translate-y-[calc((var(--circle-title-size)_-_1em)*0.09)]";

  const counterpart = $derived(connection?.counterpart);
  const title = $derived(counterpart?.displayName ?? name);
  const subtitle = $derived(counterpart && counterpart.displayName !== name ? name : undefined);
  const status = $derived.by(() => {
    if (connection?.readOnly) return "disconnected";
    if (connection?.paused || counterpart?.status === "paused") return "paused";

    return "connected";
  });
  const notConnected = $derived(external && connectionSettled && !counterpart);
</script>

<div
  class={cn(
    "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 [--circle-title-size:21px] sm:flex sm:min-h-8 sm:items-center sm:gap-x-3 sm:[--circle-title-size:22px]",
    compactConnection && "flex items-center [&_h1]:truncate",
    className,
  )}
>
  <span
    class={cn("flex size-7 shrink-0 items-center justify-center", compactConnection && "size-6")}
    aria-hidden="true"
  >
    {#if counterpart}
      <ConnectPeerLogo
        id={counterpart.id}
        organizationId={counterpart.organizationId}
        name={counterpart.displayName}
        avatarUrl={counterpart.avatarUrl}
        class={compactConnection ? "size-6" : "size-7"}
        fallbackClass="text-xs"
      />
    {:else}
      <span class="text-[26px] leading-none sm:text-[28px]">{emoji}</span>
    {/if}
  </span>
  {#if sectionLabel}
    <div class="flex min-w-0 items-center gap-2">
      <h1 class={[TITLE_CLASS, "truncate"]}>
        <a
          href={circlePath({ teamSlug: slug })}
          class="rounded-sm transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </a>
      </h1>
      <ChevronRight
        class="size-4 shrink-0 translate-y-px text-muted-foreground"
        aria-hidden="true"
      />
      <span
        class={[
          "shrink-0 text-[15px] font-normal leading-none text-muted-foreground",
          TITLE_ROW_CENTRE_CLASS,
        ]}
      >
        {sectionLabel}
      </span>
    </div>
  {:else}
    <h1 class={TITLE_CLASS}>{title}</h1>
  {/if}
  {#if subtitle || counterpart || notConnected}
    <div
      class={cn(
        "col-start-2 flex min-w-0 items-center gap-2.5",
        compactConnection && "col-start-auto shrink-0",
      )}
    >
      {#if subtitle && !compactConnection}
        <span
          class={[
            "min-w-0 shrink-[999] truncate text-[13px] leading-5 text-muted-foreground",
            CONNECTION_LINE_CENTRE_CLASS,
          ]}
        >
          {subtitle}
        </span>
      {/if}
      {#if counterpart && connection}
        <ConnectedChip
          {counterpart}
          ownPeerId={connection.ownPeerId}
          peers={connection.peers}
          {status}
          {rosterCount}
          compact={compactConnection}
          class={CONNECTION_LINE_CENTRE_CLASS}
        />
      {:else if notConnected && manageHref !== undefined}
        <a
          href={manageHref}
          onclick={onmanage}
          aria-label={m.connect_sidebar_header_not_connected_manage()}
          class={[
            CONNECT_CHIP_CLASS,
            CONNECT_CHIP_INTERACTIVE_CLASS,
            CONNECTION_LINE_CENTRE_CLASS,
            "border-dashed",
          ]}
        >
          {m.connect_sidebar_header_not_connected()}
        </a>
      {:else if notConnected}
        <span class={[CONNECT_CHIP_CLASS, CONNECTION_LINE_CENTRE_CLASS, "border-dashed"]}>
          {m.connect_sidebar_header_not_connected()}
        </span>
      {/if}
    </div>
  {/if}
</div>
