<script lang="ts">
  import type { DiscordJoinInfo } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { Option } from "effect";

  interface Props {
    invite: DiscordJoinInfo;
  }

  const { invite }: Props = $props();
</script>

<div class="flex items-center justify-center gap-3" aria-hidden="true">
  <OrgAvatarWrapper
    src={Option.getOrNull(invite.server.iconUrl)}
    name={invite.server.name}
    orgId={invite.server.name}
    class="size-12 rounded-xl"
    fallbackClass="text-sm"
  />
  <ArrowRight class="size-4 shrink-0 text-muted-foreground" />
  <OrgAvatarWrapper
    src={Option.getOrNull(invite.workspace.logoUrl)}
    name={invite.workspace.name}
    orgId={invite.workspace.name}
    class="size-12 rounded-xl"
    fallbackClass="text-sm"
  />
</div>
