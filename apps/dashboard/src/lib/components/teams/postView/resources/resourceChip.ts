import AtSign from "@lucide/svelte/icons/at-sign";
import Link from "@lucide/svelte/icons/link";
import Reply from "@lucide/svelte/icons/reply";
import Waypoints from "@lucide/svelte/icons/waypoints";
import { m } from "@reintersect/copy/messages";

export type ResourceChipIcon = typeof Link;

export type ResourceChipKind = "commented" | "link" | "mention" | "related";

export type ResourceChipState =
  | "commented"
  | "linked"
  | "linksHere"
  | "mentionedIn"
  | "mentions"
  | "related";

export interface ResourceChipAppearance {
  readonly detail: string;
  readonly icon: ResourceChipIcon;
  readonly kind: ResourceChipKind;
  readonly label: string;
  readonly tone: string;
}

const CHIP_KINDS: Record<ResourceChipKind, Pick<ResourceChipAppearance, "icon" | "tone">> = {
  commented: {
    icon: Reply,
    tone: "bg-fuchsia-500/15 text-fuchsia-700 dark:bg-fuchsia-400/15 dark:text-fuchsia-300",
  },
  link: {
    icon: Link,
    tone: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  mention: {
    icon: AtSign,
    tone: "bg-muted-foreground/15 text-foreground",
  },
  related: {
    icon: Waypoints,
    tone: "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  },
};

export const RESOURCE_CHIP_CLASS =
  "inline-flex shrink-0 items-center gap-1 rounded-full border border-transparent px-2 py-0.5 text-[11px] font-medium leading-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const RESOURCE_CHIPS: Record<ResourceChipState, ResourceChipAppearance> = {
  commented: {
    ...CHIP_KINDS.commented,
    detail: m.circles_resource_chip_commented_detail(),
    kind: "commented",
    label: m.circles_resource_chip_commented(),
  },
  linked: {
    ...CHIP_KINDS.link,
    detail: m.circles_resource_chip_linked_detail(),
    kind: "link",
    label: m.circles_resource_chip_linked(),
  },
  linksHere: {
    ...CHIP_KINDS.link,
    detail: m.circles_resource_chip_links_here_detail(),
    kind: "link",
    label: m.circles_resource_chip_links_here(),
  },
  mentionedIn: {
    ...CHIP_KINDS.mention,
    detail: m.circles_resource_chip_mentioned_in_detail(),
    kind: "mention",
    label: m.circles_resource_chip_mentioned_in(),
  },
  mentions: {
    ...CHIP_KINDS.mention,
    detail: m.circles_resource_chip_mentions_detail(),
    kind: "mention",
    label: m.circles_resource_chip_mentions(),
  },
  related: {
    ...CHIP_KINDS.related,
    detail: m.circles_resource_chip_related_detail(),
    kind: "related",
    label: m.circles_resource_chip_related(),
  },
};

export const resourceChipDetail = (state: ResourceChipState, reason: string | null) =>
  reason ? `${RESOURCE_CHIPS[state].detail} ${reason}` : RESOURCE_CHIPS[state].detail;
