import type { MemberPresence } from "@reintersect/effect/schema";
import type { CircleCardCircle, CircleMember, CircleMembership, ThisCircle } from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Order } from "effect";
import { isJoinedMember } from "$lib/components/teams/joinedMember";

export const CIRCLE_CARD_FACES = 3;

export const CIRCLE_CARD_SURFACE_CLASS =
  "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

export const CIRCLE_NAME_LINK_CLASS =
  "decoration-muted-foreground/50 underline-offset-2 hover:underline focus-visible:underline focus-visible:decoration-ring focus-visible:decoration-2 focus-visible:ring-0";

const PRESENCE_RANK = {
  online: 0,
  idle: 1,
  dnd: 2,
  offline: 3,
} satisfies Record<MemberPresence, number>;

type PresenceOf = (memberId: string) => MemberPresence;

export const circleCardCircle = ({
  id,
  slug,
  name,
  emoji,
  description,
  image,
  visibility,
}: ThisCircle) => ({
  id,
  slug,
  name,
  emoji,
  description: description?.trim() || null,
  image: image || null,
  visibility,
});

export const circleMembers = ({ teamMembers }: Pick<ThisCircle, "teamMembers">) =>
  Array.map(teamMembers, ({ id, memberId, member }) => ({
    id,
    memberId,
    name: userDisplayName(member?.user, ""),
    user: member?.user ?? null,
  }));

const byPresence = (presenceOf: PresenceOf) =>
  Order.combine(
    Order.mapInput(
      Order.number,
      ({ memberId }: CircleMember) => PRESENCE_RANK[presenceOf(memberId)],
    ),
    Order.mapInput(Order.string, ({ name }: CircleMember) => name.toLocaleLowerCase()),
  );

export const sortByPresence = <T extends CircleMember>(
  members: ReadonlyArray<T>,
  presenceOf: PresenceOf,
) => Array.sort(members, byPresence(presenceOf));

export const circleCardAction = (
  visibility: CircleCardCircle["visibility"],
  membership: CircleMembership | undefined,
) =>
  visibility === "public" && membership !== undefined && !isJoinedMember(membership)
    ? "join"
    : "open";

type ClickModifiers = Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

export const isPlainClick = (event: ClickModifiers) =>
  event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
