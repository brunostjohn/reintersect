import type { EchoActionClasses, EchoActionVariant } from "./types";

export const ECHO_ACTION_CLASSES: Readonly<Record<EchoActionVariant, EchoActionClasses>> = {
  pill: {
    button:
      "flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-card-foreground/15 bg-primary-foreground/85 px-2.5 text-[13px] text-primary shadow-sm backdrop-blur-lg transition-colors duration-150 hover:bg-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-100",
    retry: "text-muted-foreground hover:text-primary",
    inert: "cursor-default text-muted-foreground hover:bg-primary-foreground/85",
    status: "flex h-7 min-w-0 shrink items-center gap-1.5 px-1 text-[13px] text-muted-foreground",
    link: "flex h-7 min-w-0 shrink items-center gap-1 rounded-md px-1 text-[13px] text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    icon: "flex shrink-0 items-center",
    label: "truncate",
  },
  inline: {
    button:
      "relative flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2 text-xs font-medium text-foreground transition-colors duration-150 before:absolute before:-inset-x-1 before:-inset-y-1.5 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-100",
    retry: "text-muted-foreground hover:text-foreground",
    inert: "cursor-default text-muted-foreground hover:bg-transparent",
    status: "flex min-w-0 items-start gap-1.5 text-xs leading-4 text-muted-foreground",
    link: "flex min-w-0 items-start gap-1.5 rounded-sm text-xs leading-4 text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    icon: "flex h-[1lh] shrink-0 items-center",
    label: "min-w-0 [overflow-wrap:anywhere] [text-wrap:pretty]",
  },
};
