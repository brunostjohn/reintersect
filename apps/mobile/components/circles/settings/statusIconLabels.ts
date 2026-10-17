import type { CircleStatusIcon } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { CircleStatusIconSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

export const STATUS_ICON_LABELS: Record<CircleStatusIcon, () => string> = {
  "circle-dot": m.circle_chat_settings_icon_circle_dot,
  "message-circle": m.circle_chat_settings_icon_message_circle,
  "messages-square": m.circle_chat_settings_icon_messages_square,
  lightbulb: m.circle_chat_settings_icon_lightbulb,
  search: m.circle_chat_settings_icon_search,
  eye: m.circle_chat_settings_icon_eye,
  hourglass: m.circle_chat_settings_icon_hourglass,
  clock: m.circle_chat_settings_icon_clock,
  "calendar-clock": m.circle_chat_settings_icon_calendar_clock,
  pause: m.circle_chat_settings_icon_pause,
  hand: m.circle_chat_settings_icon_hand,
  "thumbs-up": m.circle_chat_settings_icon_thumbs_up,
  handshake: m.circle_chat_settings_icon_handshake,
  scale: m.circle_chat_settings_icon_scale,
  "circle-check": m.circle_chat_settings_icon_circle_check,
  "shield-check": m.circle_chat_settings_icon_shield_check,
  flag: m.circle_chat_settings_icon_flag,
  target: m.circle_chat_settings_icon_target,
  hammer: m.circle_chat_settings_icon_hammer,
  wrench: m.circle_chat_settings_icon_wrench,
  code: m.circle_chat_settings_icon_code,
  "git-branch": m.circle_chat_settings_icon_git_branch,
  "git-pull-request": m.circle_chat_settings_icon_git_pull_request,
  "git-merge": m.circle_chat_settings_icon_git_merge,
  "flask-conical": m.circle_chat_settings_icon_flask_conical,
  bug: m.circle_chat_settings_icon_bug,
  palette: m.circle_chat_settings_icon_palette,
  "pen-line": m.circle_chat_settings_icon_pen_line,
  "file-text": m.circle_chat_settings_icon_file_text,
  "list-checks": m.circle_chat_settings_icon_list_checks,
  "clipboard-check": m.circle_chat_settings_icon_clipboard_check,
  package: m.circle_chat_settings_icon_package,
  rocket: m.circle_chat_settings_icon_rocket,
  send: m.circle_chat_settings_icon_send,
  megaphone: m.circle_chat_settings_icon_megaphone,
  "chart-line": m.circle_chat_settings_icon_chart_line,
  users: m.circle_chat_settings_icon_users,
  ban: m.circle_chat_settings_icon_ban,
  "triangle-alert": m.circle_chat_settings_icon_triangle_alert,
  archive: m.circle_chat_settings_icon_archive,
};

const decodeStatusIcon = Schema.decodeUnknownOption(CircleStatusIconSchema);

export const statusIconChoice = (icon: string | null) => Option.getOrNull(decodeStatusIcon(icon));
