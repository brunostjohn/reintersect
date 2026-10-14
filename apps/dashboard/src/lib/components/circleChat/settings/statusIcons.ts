import type { CircleStatusIcon } from "@reintersect/effect/schema";
import Archive from "@lucide/svelte/icons/archive";
import Ban from "@lucide/svelte/icons/ban";
import Bug from "@lucide/svelte/icons/bug";
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import ChartLine from "@lucide/svelte/icons/chart-line";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CircleDot from "@lucide/svelte/icons/circle-dot";
import ClipboardCheck from "@lucide/svelte/icons/clipboard-check";
import Clock from "@lucide/svelte/icons/clock";
import Code from "@lucide/svelte/icons/code";
import Eye from "@lucide/svelte/icons/eye";
import FileText from "@lucide/svelte/icons/file-text";
import Flag from "@lucide/svelte/icons/flag";
import FlaskConical from "@lucide/svelte/icons/flask-conical";
import GitBranch from "@lucide/svelte/icons/git-branch";
import GitMerge from "@lucide/svelte/icons/git-merge";
import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
import Hammer from "@lucide/svelte/icons/hammer";
import Hand from "@lucide/svelte/icons/hand";
import Handshake from "@lucide/svelte/icons/handshake";
import Hourglass from "@lucide/svelte/icons/hourglass";
import Lightbulb from "@lucide/svelte/icons/lightbulb";
import ListChecks from "@lucide/svelte/icons/list-checks";
import Megaphone from "@lucide/svelte/icons/megaphone";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Package from "@lucide/svelte/icons/package";
import Palette from "@lucide/svelte/icons/palette";
import Pause from "@lucide/svelte/icons/pause";
import PenLine from "@lucide/svelte/icons/pen-line";
import Rocket from "@lucide/svelte/icons/rocket";
import Scale from "@lucide/svelte/icons/scale";
import Search from "@lucide/svelte/icons/search";
import Send from "@lucide/svelte/icons/send";
import ShieldCheck from "@lucide/svelte/icons/shield-check";
import Target from "@lucide/svelte/icons/target";
import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import Users from "@lucide/svelte/icons/users";
import Wrench from "@lucide/svelte/icons/wrench";
import { m } from "@reintersect/copy/messages";
import { CircleStatusIconSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export type StatusIconComponent = typeof Archive;

export interface StatusIconEntry {
  readonly component: StatusIconComponent;
  readonly label: () => string;
}

export const STATUS_ICONS: Record<CircleStatusIcon, StatusIconEntry> = {
  "circle-dot": { component: CircleDot, label: m.circle_chat_settings_icon_circle_dot },
  "message-circle": {
    component: MessageCircle,
    label: m.circle_chat_settings_icon_message_circle,
  },
  "messages-square": {
    component: MessagesSquare,
    label: m.circle_chat_settings_icon_messages_square,
  },
  lightbulb: { component: Lightbulb, label: m.circle_chat_settings_icon_lightbulb },
  search: { component: Search, label: m.circle_chat_settings_icon_search },
  eye: { component: Eye, label: m.circle_chat_settings_icon_eye },
  hourglass: { component: Hourglass, label: m.circle_chat_settings_icon_hourglass },
  clock: { component: Clock, label: m.circle_chat_settings_icon_clock },
  "calendar-clock": {
    component: CalendarClock,
    label: m.circle_chat_settings_icon_calendar_clock,
  },
  pause: { component: Pause, label: m.circle_chat_settings_icon_pause },
  hand: { component: Hand, label: m.circle_chat_settings_icon_hand },
  "thumbs-up": { component: ThumbsUp, label: m.circle_chat_settings_icon_thumbs_up },
  handshake: { component: Handshake, label: m.circle_chat_settings_icon_handshake },
  scale: { component: Scale, label: m.circle_chat_settings_icon_scale },
  "circle-check": { component: CircleCheck, label: m.circle_chat_settings_icon_circle_check },
  "shield-check": { component: ShieldCheck, label: m.circle_chat_settings_icon_shield_check },
  flag: { component: Flag, label: m.circle_chat_settings_icon_flag },
  target: { component: Target, label: m.circle_chat_settings_icon_target },
  hammer: { component: Hammer, label: m.circle_chat_settings_icon_hammer },
  wrench: { component: Wrench, label: m.circle_chat_settings_icon_wrench },
  code: { component: Code, label: m.circle_chat_settings_icon_code },
  "git-branch": { component: GitBranch, label: m.circle_chat_settings_icon_git_branch },
  "git-pull-request": {
    component: GitPullRequest,
    label: m.circle_chat_settings_icon_git_pull_request,
  },
  "git-merge": { component: GitMerge, label: m.circle_chat_settings_icon_git_merge },
  "flask-conical": { component: FlaskConical, label: m.circle_chat_settings_icon_flask_conical },
  bug: { component: Bug, label: m.circle_chat_settings_icon_bug },
  palette: { component: Palette, label: m.circle_chat_settings_icon_palette },
  "pen-line": { component: PenLine, label: m.circle_chat_settings_icon_pen_line },
  "file-text": { component: FileText, label: m.circle_chat_settings_icon_file_text },
  "list-checks": { component: ListChecks, label: m.circle_chat_settings_icon_list_checks },
  "clipboard-check": {
    component: ClipboardCheck,
    label: m.circle_chat_settings_icon_clipboard_check,
  },
  package: { component: Package, label: m.circle_chat_settings_icon_package },
  rocket: { component: Rocket, label: m.circle_chat_settings_icon_rocket },
  send: { component: Send, label: m.circle_chat_settings_icon_send },
  megaphone: { component: Megaphone, label: m.circle_chat_settings_icon_megaphone },
  "chart-line": { component: ChartLine, label: m.circle_chat_settings_icon_chart_line },
  users: { component: Users, label: m.circle_chat_settings_icon_users },
  ban: { component: Ban, label: m.circle_chat_settings_icon_ban },
  "triangle-alert": {
    component: TriangleAlert,
    label: m.circle_chat_settings_icon_triangle_alert,
  },
  archive: { component: Archive, label: m.circle_chat_settings_icon_archive },
};

export const statusIconFrom = Schema.decodeUnknownOption(CircleStatusIconSchema);
