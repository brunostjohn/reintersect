import { cn } from "@reintersect/ui/utils";

export const MACHINE_TITLE_TONE = "text-foreground/75";

export const VIEW_SEARCH_CLASS =
  "h-8 gap-1.5 rounded-md border-border/70 bg-transparent px-3 transition-colors hover:border-border focus-within:border-border [@media(pointer:coarse)]:h-9 md:[&_input]:text-[13px] [&_input]:text-ellipsis [&_svg]:size-3.5";

const VIEW_PILL_CLASS =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(pointer:coarse)]:h-9";

export const viewPillClass = (selected: boolean) =>
  cn(
    VIEW_PILL_CLASS,
    selected
      ? "bg-muted text-foreground"
      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
  );
