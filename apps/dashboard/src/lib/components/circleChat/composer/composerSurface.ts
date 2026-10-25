export const COMPOSER_SURFACE_CLASS =
  "border-muted-foreground/15 bg-[color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--background)))]";

export const COMPOSER_SECTION_CLASS =
  "relative w-full shrink-0 px-2 pt-2 pb-[max(0.75rem,var(--viewport-safe-bottom,0px))] sm:px-4 [[data-keyboard=open]_&]:pb-2";

export const COMPOSER_SHELL_CLASS =
  "relative w-full min-w-0 rounded-3xl border p-1 transition-colors";

export const COMPOSER_FOCUSED_CLASS = "sm:border-muted-foreground/30";

export const COMPOSER_SCROLL_CLASS =
  "max-h-40 sm:max-h-[min(40dvh,20rem)] [&_[data-scroll-area-viewport]]:overscroll-none";

export const COMPOSER_EDITOR_CLASS = "px-3 pt-2 pb-1.5";

export const COMPOSER_FOOTER_CLASS = "px-4 pt-1.5";

export const COMPOSER_ACTIONS_ROW_CLASS = "flex w-full items-center gap-1 px-1 pb-1";

export const COMPOSER_ACTIONS_GROUP_CLASS = "flex min-w-0 flex-1 items-center gap-0.5";

export const COMPOSER_HINT_CLASS =
  "min-w-0 truncate text-[11px] text-muted-foreground max-md:hidden";

export const COMPOSER_ACTION_CLASS =
  "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:size-9";

export const COMPOSER_VOICE_RETURN_CLASS =
  "transition-opacity duration-150 ease-linear motion-reduce:transition-none";
