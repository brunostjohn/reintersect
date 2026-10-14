import "./appLogGrid.css";

export const LOG_ROW_CLASS =
  "relative grid min-h-9 items-center gap-x-2 rounded-md py-1 pe-1 ps-2 transition-colors";

export const LOG_ICON_SLOT_CLASS = "flex h-5 w-4 shrink-0 items-center";

export const LOG_COLUMN_CLASS = "relative mx-auto w-full max-w-3xl pb-4 pt-1";

export const LOG_TOOLBAR_CLASS =
  "@container/app-log-head mx-auto w-full max-w-3xl shrink-0 px-3 pb-1 pt-3";

export const LOG_TOOLBAR_ROW_CLASS =
  "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2 @[34rem]/app-log-head:flex-nowrap";

export const LOG_TOOLBAR_SEARCH_CLASS =
  "order-last w-full @[34rem]/app-log-head:order-none @[34rem]/app-log-head:ms-auto @[34rem]/app-log-head:w-64 @[34rem]/app-log-head:shrink-0";

export const LOG_TOOLBAR_ACTIONS_CLASS =
  "ms-auto flex shrink-0 items-center gap-1.5 @[34rem]/app-log-head:ms-0";
