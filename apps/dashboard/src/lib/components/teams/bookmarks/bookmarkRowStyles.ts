export const BOOKMARK_SECTION_TITLE_CLASS =
  "mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground";

export const DROP_INDICATOR_RESET_CLASS =
  "[&.drop-after]:after:content-none [&.drop-before]:before:content-none";

export const BOOKMARK_ROW_CLASS = `flex min-w-0 transition-opacity data-[drag-source]:opacity-40 ${DROP_INDICATOR_RESET_CLASS}`;

export const BOOKMARK_CHILD_INDENT_CLASS = "pl-7";

export const BOOKMARK_ROW_SURFACE_CLASS =
  "group/row flex min-w-0 flex-1 items-center gap-1 rounded-md pr-1 transition-[background-color,box-shadow] duration-150 hover:bg-muted-foreground/30 [[data-dragging]_&:not([data-nest-target])]:hover:bg-transparent data-[nest-target]:bg-muted-foreground/30 data-[nest-target]:ring-1 data-[nest-target]:ring-inset data-[nest-target]:ring-foreground/30";

export const BOOKMARK_ROW_CONTROL_CLASS =
  "flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1 py-1 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [[data-dragging]_&]:pointer-events-none";

export const BOOKMARK_ROW_ACTION_CLASS =
  "size-6 shrink-0 p-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 [[data-dragging]_&]:pointer-events-none [[data-dragging]_&]:!opacity-0 [&_svg]:size-3.5";

export const BOOKMARK_ADD_ROW_CLASS =
  "flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/30 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground";
