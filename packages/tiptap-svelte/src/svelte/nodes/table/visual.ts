export const TABLE_BAR_CONTROL_CLASS =
  "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-lg px-1.5 text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-expanded:bg-muted/50 aria-pressed:bg-muted aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-w-10 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

export const TABLE_BAR_DESTRUCTIVE_CLASS =
  "text-destructive hover:bg-destructive/10 dark:text-red-400";

export const TABLE_BAR_SEPARATOR_CLASS = "mx-0.5 h-5 bg-card-foreground/10";

export const TABLE_BAR_MENU_ITEM_CLASS =
  "gap-2 data-[disabled]:pointer-events-auto data-[disabled]:cursor-not-allowed";

export const TABLE_BAR_MENU_DESTRUCTIVE_ITEM_CLASS =
  "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400";

export const TABLE_EDGE_STRIP_CLASS =
  "group pointer-events-auto absolute flex items-center justify-center outline-none animate-in fade-in-0 duration-150 motion-reduce:animate-none aria-disabled:cursor-not-allowed";

export const TABLE_EDGE_STRIP_BAR_CLASS =
  "flex items-center justify-center rounded-md bg-muted/70 text-muted-foreground ring-1 ring-inset ring-[color:var(--thread-edge,hsl(var(--border)/0.7))] transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring/60 [&_svg]:size-3";

export const TABLE_EDGE_STRIP_BAR_ENABLED_CLASS =
  "group-hover:bg-muted group-hover:text-foreground";

export const TABLE_EDGE_STRIP_BAR_DISABLED_CLASS = "opacity-40";

export const TABLE_BAR_TOOLTIP_PLACEMENT = {
  side: "bottom",
  sideOffset: 6,
  avoidCollisions: false,
} as const;

export const TABLE_BAR_MENU_TOOLTIP_PLACEMENT = {
  side: "right",
  sideOffset: 8,
  avoidCollisions: false,
} as const;
