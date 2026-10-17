import type { MemberPresence } from "@reintersect/effect/schema";
import type {
  CircleCardAction,
  CircleCardCircle,
  CircleMember,
  CircleMembership,
  ThisCircle,
} from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Order } from "effect";

export const CIRCLE_CARD_FACES = 3;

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
  imageTransformedAt,
  visibility,
}: ThisCircle): CircleCardCircle => ({
  id,
  slug,
  name,
  emoji,
  description: description?.trim() || null,
  image: image || null,
  imageTransformedAt: imageTransformedAt ?? null,
  visibility,
});

export const circleMembers = ({ teamMembers }: Pick<ThisCircle, "teamMembers">) =>
  Array.map(
    teamMembers,
    ({ id, memberId, member }): CircleMember => ({
      id,
      memberId,
      name: userDisplayName(member?.user, ""),
    }),
  );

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

export const circleCardFaces = (members: ReadonlyArray<CircleMember>, presenceOf: PresenceOf) =>
  Array.take(sortByPresence(members, presenceOf), CIRCLE_CARD_FACES);

export const circleCardAction = (
  visibility: CircleCardCircle["visibility"],
  membership: CircleMembership | undefined,
): CircleCardAction =>
  visibility === "public" && membership !== undefined && membership.joinedAt == null
    ? "join"
    : "open";
