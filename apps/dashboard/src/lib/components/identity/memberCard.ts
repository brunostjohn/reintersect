import type { MemberPresence } from "@reintersect/effect/schema";
import type { ActorIdentity } from "$lib/identity/actorIdentity";
import type { PresenceChoice } from "$lib/presence/types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { PRESENCE_CHOICE_LABELS } from "$lib/presence/memberStatus";

export const MEMBER_CARD_SURFACE_CLASS =
  "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-0 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

export const MEMBER_CARD_FRAME_CLASS =
  "relative overflow-clip rounded-[inherit] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:border after:border-card-foreground/15";

export const MEMBER_PRESENCE_LABELS = {
  online: PRESENCE_CHOICE_LABELS.online,
  idle: PRESENCE_CHOICE_LABELS.idle,
  dnd: PRESENCE_CHOICE_LABELS.dnd,
  offline: m.member_card_presence_offline(),
} satisfies Record<MemberPresence, string>;

export const MEMBER_PRESENCE_GLYPHS = {
  online: "online",
  idle: "idle",
  dnd: "dnd",
  offline: "invisible",
} satisfies Record<MemberPresence, PresenceChoice>;

export const hoverCardMemberId = (identity: ActorIdentity) =>
  identity.kind === "member" && identity.user !== null ? identity.avatarId : null;

const zonedTimeFormatter = Option.liftThrowable(
  (timeZone: string) =>
    new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }),
);

interface ZonedTimeOptions {
  readonly time: number;
  readonly timeZone: string;
}

export const formatZonedTime = ({ time, timeZone }: ZonedTimeOptions) =>
  Option.map(zonedTimeFormatter(timeZone), (formatter) => formatter.format(time));
