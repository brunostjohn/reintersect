import AtSign from "@lucide/svelte/icons/at-sign";
import Link from "@lucide/svelte/icons/link";
import Reply from "@lucide/svelte/icons/reply";
import Waypoints from "@lucide/svelte/icons/waypoints";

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
    detail: "Reintersect posted this conversation's context as a comment on it.",
    kind: "commented",
    label: "Commented",
  },
  linked: {
    ...CHIP_KINDS.link,
    detail: "This conversation links to it.",
    kind: "link",
    label: "Linked",
  },
  linksHere: {
    ...CHIP_KINDS.link,
    detail: "It links back to this conversation.",
    kind: "link",
    label: "Links here",
  },
  mentionedIn: {
    ...CHIP_KINDS.mention,
    detail: "It mentions this conversation.",
    kind: "mention",
    label: "Mentioned in",
  },
  mentions: {
    ...CHIP_KINDS.mention,
    detail: "This conversation mentions it.",
    kind: "mention",
    label: "Mentions",
  },
  related: {
    ...CHIP_KINDS.related,
    detail: "No one linked it. Reintersect matched it to this conversation.",
    kind: "related",
    label: "Related",
  },
};

export const resourceChipDetail = (state: ResourceChipState, reason: string | null) =>
  reason ? `${RESOURCE_CHIPS[state].detail} ${reason}` : RESOURCE_CHIPS[state].detail;
