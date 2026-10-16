<script lang="ts">
  import { cn } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { wrapApollo } from "$lib/utils";

  type AppLogoSize = "row" | "list" | "header" | "toast" | "hero";

  const SIZES = {
    row: { box: "size-6", initials: "text-[10px]" },
    list: { box: "size-9", initials: "text-xs" },
    header: { box: "size-10", initials: "text-sm" },
    toast: { box: "size-12", initials: "text-base" },
    hero: { box: "size-14", initials: "text-lg" },
  } satisfies Record<AppLogoSize, { box: string; initials: string }>;

  interface Props {
    appId: string;
    name: string;
    iconAssetId?: string | null;
    previewSrc?: string;
    neutral?: boolean;
    size?: AppLogoSize;
    class?: string;
  }

  const {
    appId,
    name,
    iconAssetId,
    previewSrc,
    neutral = false,
    size = "row",
    class: className,
  }: Props = $props();
</script>

<OrgAvatarWrapper
  src={previewSrc ?? wrapApollo(iconAssetId)}
  {name}
  orgId={appId}
  {neutral}
  class={cn("shrink-0", SIZES[size].box, className)}
  fallbackClass={SIZES[size].initials}
/>
