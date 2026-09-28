import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CircleDraftGroupSource,
  CirclePlacement,
  CircleSkipReason,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { Array, HashSet, Option, Order, pipe } from "effect";
import slugify from "slugify";

export const SKIP_REASON_ORDER = [
  "archived",
  "empty",
  "botFeed",
  "user",
] as const satisfies readonly CircleSkipReason[];

const OWN_CIRCLE_EMOJI = "💬";

export const CIRCLE_NAME_MAX_LENGTH = 80;

export const OWN_KEY_PREFIX = "own:";

export const CHANNEL_NAME_ORDER = Order.mapInput(
  Order.string,
  (channel: CircleDraftChannel) => channel.name,
);

export const circleDisplayName = (group: Pick<CircleDraftGroup, "name">) =>
  group.name.trim() || m.slack_import_untitled_circle();

const titleCase = (channelName: string) =>
  pipe(
    channelName.replace(/^#/, "").split(/[-_\s]+/),
    Array.filter((word) => word.length > 0),
    Array.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`),
    Array.join(" "),
  );

const baseSlug = (name: string) =>
  slugify(name, { lower: true, strict: true, trim: true }).replace(/-+/g, "-") || "circle";

export const uniqueSlug = (name: string, taken: HashSet.HashSet<string>) => {
  const base = baseSlug(name);

  return pipe(
    Array.range(1, HashSet.size(taken) + 1),
    Array.map((suffix) => (suffix === 1 ? base : `${base}-${suffix}`)),
    Array.findFirst((slug) => !HashSet.has(taken, slug)),
    Option.getOrElse(() => `${base}-${createId()}`),
  );
};

export const seedPlacement = ({ groupId, decision }: CircleDraftChannel): CirclePlacement | null =>
  groupId === null ? null : { kind: decision === "fold" ? "fold" : "group", key: groupId };

export const draftGroup = (
  group: CircleDraftGroupSource,
  previous: Option.Option<CircleDraftGroup>,
): CircleDraftGroup => {
  const existingTeamId = group.isGeneral ? group.teamId : null;

  return {
    key: group.id,
    groupId: group.id,
    name: group.name,
    emoji: group.emoji,
    included: true,
    isGeneral: group.isGeneral,
    reason: group.proposedReason,
    existingTeamId,
    teamId:
      existingTeamId ??
      Option.match(previous, { onNone: createId, onSome: ({ teamId }) => teamId }),
    teamMemberId: Option.match(previous, {
      onNone: createId,
      onSome: ({ teamMemberId }) => teamMemberId,
    }),
  };
};

export const ownDraftGroup = (channel: CircleDraftChannel): CircleDraftGroup => ({
  key: `${OWN_KEY_PREFIX}${channel.id}`,
  groupId: createId(),
  name: titleCase(channel.name),
  emoji: OWN_CIRCLE_EMOJI,
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  teamId: createId(),
  teamMemberId: createId(),
});
