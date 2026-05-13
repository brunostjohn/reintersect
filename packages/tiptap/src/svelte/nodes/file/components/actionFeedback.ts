import type { ActionFeedbackTooltips } from "@reintersect/ui";

export const DOWNLOAD_FILE_TOOLTIPS = {
  running: "Downloading...",
  completed: "Downloaded!",
  idle: "Download file",
  toast: "File downloaded",
} satisfies ActionFeedbackTooltips;

export const COPY_FILE_LINK_TOOLTIPS = {
  running: "Copying link...",
  completed: "Link copied!",
  idle: "Copy file link",
  toast: "Link copied to clipboard",
} satisfies ActionFeedbackTooltips;
