import { cn } from "@reintersect/ui/utils";

export const mentionChipClass = (highlighted: boolean) =>
  cn(
    "mention-chip notiptap inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border px-1.5 align-middle -translate-y-[0.1em] font-normal leading-[inherit] no-underline decoration-transparent transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
    highlighted
      ? "border-brand-500/35 bg-brand-500/15 text-brand-800 hover:bg-brand-500/20 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200"
      : "border-border/80 bg-muted/80 text-foreground/85 hover:bg-muted",
  );
