import type { ActionFeedbackTooltips } from "@reintersect/ui";
import { m } from "@reintersect/copy/messages";

export const DOWNLOAD_FILE_TOOLTIPS = {
  running: m.editor_file_download_running(),
  completed: m.editor_file_download_completed(),
  idle: m.editor_file_download(),
  toast: m.editor_file_download_toast(),
} satisfies ActionFeedbackTooltips;

export const COPY_FILE_LINK_TOOLTIPS = {
  running: m.editor_file_copy_link_running(),
  completed: m.editor_file_copy_link_completed(),
  idle: m.editor_file_copy_link(),
  toast: m.editor_file_copy_link_toast(),
} satisfies ActionFeedbackTooltips;
