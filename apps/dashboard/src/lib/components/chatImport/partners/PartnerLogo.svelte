<script lang="ts">
  import type { PartnerIdentity } from "./types";
  import Building2 from "@lucide/svelte/icons/building-2";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    partner: Pick<PartnerIdentity, "teamId" | "name" | "iconUrl">;
    class?: string;
  }

  const { partner, class: className }: Props = $props();
</script>

{#if partner.name === null && partner.iconUrl === null}
  <span
    class={cn(
      "flex shrink-0 items-center justify-center rounded-[20%] bg-muted text-muted-foreground ring-1 ring-black/10 dark:ring-white/15",
      className,
    )}
    aria-hidden="true"
  >
    <Building2 class="size-1/2" />
  </span>
{:else}
  <ConnectPeerLogo
    id={partner.teamId}
    name={partner.name ?? ""}
    avatarUrl={partner.iconUrl}
    class={cn("shrink-0", className)}
    fallbackClass="text-[11px]"
  />
{/if}
