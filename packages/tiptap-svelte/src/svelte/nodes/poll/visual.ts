export const POLL_FRAME_CLASS =
  "notiptap notiptap-subtree @container relative my-3 block w-full min-w-0 rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))] text-foreground";

export const POLL_RULE_CLASS = "border-[color:var(--thread-rule,hsl(var(--border)/0.7))]";

export const POLL_ROW_CLASS =
  "relative flex min-h-10 items-center gap-3 rounded-lg bg-foreground/[0.04] px-3 py-2 text-sm [@media(pointer:coarse)]:min-h-11";

export const POLL_FOOTER_BUTTON_CLASS =
  "inline-flex min-h-7 items-center gap-1 rounded-md px-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none aria-expanded:bg-foreground/[0.06] aria-expanded:text-foreground [@media(pointer:coarse)]:min-h-10";

export const POLL_ICON_BUTTON_CLASS =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,opacity] hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30 [@media(pointer:coarse)]:size-9";
