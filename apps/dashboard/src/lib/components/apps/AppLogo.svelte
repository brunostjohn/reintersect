<script lang="ts">
  import { cn } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { appIconSources } from "./appIcon";

  type AppLogoSize = "row" | "list" | "header" | "toast" | "hero";

  const SIZES = {
    row: { box: "size-6", initials: "text-[10px]", sizes: "24px" },
    list: { box: "size-9", initials: "text-xs", sizes: "36px" },
    header: { box: "size-10", initials: "text-sm", sizes: "40px" },
    toast: { box: "size-12", initials: "text-base", sizes: "48px" },
    hero: { box: "size-14", initials: "text-lg", sizes: "56px" },
  } satisfies Record<AppLogoSize, { box: string; initials: string; sizes: string }>;

  interface Props {
    appId: string;
    name: string;
    iconAssetId?: string | null;
    iconTransformedAt?: number | null;
    previewSrc?: string;
    neutral?: boolean;
    size?: AppLogoSize;
    class?: string;
  }

  const {
    appId,
    name,
    iconAssetId,
    iconTransformedAt,
    previewSrc,
    neutral = false,
    size = "row",
    class: className,
  }: Props = $props();

  const icon = $derived(appIconSources({ iconAssetId, iconTransformedAt }));
</script>

<OrgAvatarWrapper
  src={previewSrc ?? icon.iconUrl}
  srcset={previewSrc ? undefined : icon.iconSrcset}
  sizes={SIZES[size].sizes}
  {name}
  orgId={appId}
  {neutral}
  class={cn("shrink-0", SIZES[size].box, className)}
  fallbackClass={SIZES[size].initials}
/>
