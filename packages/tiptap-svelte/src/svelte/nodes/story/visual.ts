export const STORY_GATE_MARK_CLASS =
  "rounded-[3px] transition-colors duration-150 [-webkit-box-decoration-break:clone] [box-decoration-break:clone] motion-reduce:transition-none data-[story-gate-lead]:before:whitespace-normal data-[story-gate-lead]:before:content-['_'] [&[data-story-gate-lead]>[data-story-gate-lock]]:me-0 has-[>[data-story-gate-lock]:focus-visible]:bg-muted/60 has-[>[data-story-gate-lock][data-state=delayed-open]]:bg-muted/60 has-[>[data-story-gate-lock][data-state=instant-open]]:bg-muted/60 [@media(hover:hover)]:has-[>[data-story-gate-lock]:hover]:bg-muted/60";

export const STORY_GATE_LOCK_CLASS =
  "me-[0.25em] inline-flex cursor-default select-none items-center align-[-0.1em] text-muted-foreground/70 outline-none transition-colors duration-150 hover:text-muted-foreground focus-visible:text-muted-foreground motion-reduce:transition-none data-[state=delayed-open]:text-muted-foreground data-[state=instant-open]:text-muted-foreground";

export const STORY_GATE_LOCK_ICON_CLASS = "pointer-events-none size-[0.9em]";

export const STORY_GATE_TOOLTIP_CLASS = "max-w-xs text-xs";

export const STORY_PRIVATE_SECTION_CLASS =
  "relative isolate my-3 whitespace-normal before:pointer-events-none before:absolute before:-inset-x-2 before:-inset-y-1.5 before:-z-10 before:rounded-lg before:bg-muted/50 before:opacity-0 before:transition-opacity before:duration-150 motion-reduce:before:transition-none has-[>[data-story-private-lock]:focus-visible]:before:opacity-100 has-[>[data-story-private-lock][aria-expanded=true]]:before:opacity-100 [@media(hover:hover)]:has-[>[data-story-private-lock]:hover]:before:opacity-100";

export const STORY_PRIVATE_CONTENT_CLASS =
  "whitespace-break-spaces [&>div>:first-child_*]:indent-0 [&>div>h1:first-child]:indent-[1.05em] [&>div>h2:first-child]:indent-[1.05em] [&>div>h3:first-child]:indent-[1.05em] [&>div>p:first-child]:indent-[1.1em] [&>div>p.is-empty:first-child::before]:ms-[1.1em] [&>div>ul:first-child]:ps-[2.1em] [&>div>ol:first-child]:ps-[1.1em]";

export const STORY_PRIVATE_LOCK_CLASS =
  "absolute -start-4 top-0 flex h-[1lh] w-[0.8em] select-none items-center justify-center leading-[var(--tiptap-paragraph-leading)] text-muted-foreground/70 transition-colors duration-150 motion-reduce:transition-none";

export const STORY_PRIVATE_LOCK_PLACEMENT_CLASS =
  "has-[~[data-story-private-content]>div>p:first-child]:start-0 has-[~[data-story-private-content]>div>ul:first-child]:start-0 has-[~[data-story-private-content]>div>ol:first-child]:start-0 has-[~[data-story-private-content]>div>h1:first-child]:start-0 has-[~[data-story-private-content]>div>h1:first-child]:w-[0.75em] has-[~[data-story-private-content]>div>h1:first-child]:text-xl has-[~[data-story-private-content]>div>h1:first-child]:leading-[1.2] sm:has-[~[data-story-private-content]>div>h1:first-child]:text-2xl has-[~[data-story-private-content]>div>h2:first-child]:start-0 has-[~[data-story-private-content]>div>h2:first-child]:w-[0.75em] has-[~[data-story-private-content]>div>h2:first-child]:text-lg has-[~[data-story-private-content]>div>h2:first-child]:leading-[1.25] sm:has-[~[data-story-private-content]>div>h2:first-child]:text-xl has-[~[data-story-private-content]>div>h3:first-child]:start-0 has-[~[data-story-private-content]>div>h3:first-child]:w-[0.75em] has-[~[data-story-private-content]>div>h3:first-child]:text-base has-[~[data-story-private-content]>div>h3:first-child]:leading-[1.3] sm:has-[~[data-story-private-content]>div>h3:first-child]:text-lg";

export const STORY_PRIVATE_LOCK_INTERACTIVE_CLASS =
  "cursor-pointer rounded-[3px] after:absolute after:-inset-x-1.5 after:inset-y-0 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground";

export const STORY_PRIVATE_LOCK_ICON_CLASS = "pointer-events-none size-full";

export const STORY_OFFSTAGE_CLASS = "!hidden";

export const STORY_REGION_LABEL_CLASS =
  "notiptap m-0 mb-1.5 mt-6 select-none text-[13px] font-medium leading-5 text-muted-foreground";

export const STORY_TITLE_ROW_CLASS =
  "group/title relative mb-4 flex items-start gap-2.5 whitespace-normal pe-[var(--story-title-actions-width,0px)] text-2xl font-semibold leading-[1.25] tracking-[-0.025em] text-foreground";

export const STORY_POPOVER_HEADING_CLASS =
  "m-0 px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground";

export const STORY_POPOVER_SEPARATOR_CLASS = "mx-1 my-1.5 h-px bg-card-foreground/10";

export const STORY_GATE_PEOPLE_LIMIT = 8;

export const STORY_AGENT_PROMPT_CLASS =
  "my-2 flex min-h-11 items-center gap-2 whitespace-normal rounded-xl border border-border/70 bg-background py-1.5 pe-1.5 ps-3.5";

export const STORY_AGENT_SUBMIT_CLASS =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-disabled:cursor-default aria-disabled:bg-brand-600/60 aria-disabled:text-white/80";

export const STORY_LIVE_BLOCK_CLASS = "notiptap-subtree my-3 whitespace-normal";

export const STORY_MESSAGE_RUN_GONE_ATTRIBUTE = "data-story-message-run-gone";

export const STORY_MESSAGE_RUN_CLASS = `${STORY_LIVE_BLOCK_CLASS} has-[>[data-story-message-run-gone]]:hidden`;

export const STORY_CHART_CLASS = `${STORY_LIVE_BLOCK_CLASS} min-w-0 rounded-xl border border-border/70 px-4 pb-3 pt-3.5 text-sm leading-[21px] text-foreground`;

export const STORY_CHART_CITATIONS_CLASS =
  "shrink-0 whitespace-nowrap text-[13px] font-normal leading-5 text-muted-foreground tabular-nums";

export const STORY_CHART_CITATIONS_HIT_CLASS = "py-1 [@media(pointer:coarse)]:py-3";

export const STORY_BUBBLE_SURFACE_CLASS =
  "flex rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

export const STORY_STEER_SUBMIT_CLASS =
  "inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full bg-brand-600 px-3 text-[13px] font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-disabled:cursor-default aria-disabled:bg-brand-600/60 aria-disabled:text-white/80";

export const STORY_GATE_CHOICE_LIMIT = 8;
