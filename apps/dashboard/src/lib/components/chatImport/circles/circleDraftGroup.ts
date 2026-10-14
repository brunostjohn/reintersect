import type {
  CircleDraftChannel,
  CircleDraftGroup,
  CirclePlacement,
  CircleSkipReason,
  ShownSkipReason,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { RESERVED_CIRCLE_SLUGS } from "@reintersect/effect/schema";
import { Array, HashSet, Option, Order, pipe } from "effect";
import slugify from "slugify";
import { NO_WIDENED } from "./circlePrivacy";

export const SKIP_REASON_ORDER = [
  "archived",
  "empty",
  "botFeed",
  "inactive",
  "user",
] as const satisfies readonly CircleSkipReason[];

export const DEFAULT_CIRCLE_EMOJI = "💬";

export const CIRCLE_NAME_MAX_LENGTH = 80;

export const CHANNEL_NAME_ORDER = Order.mapInput(
  Order.string,
  (channel: Pick<CircleDraftChannel, "name">) => channel.name,
);

export const isSharedChannel = ({
  sharedWithTeamIds,
}: Pick<CircleDraftChannel, "sharedWithTeamIds">) => sharedWithTeamIds.length > 0;

export const circleDisplayName = (group: Pick<CircleDraftGroup, "name">) =>
  group.name.trim() || m.chat_import_untitled_circle();

export const suggestedCircleName = (channelName: string) =>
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
  const blocked = HashSet.union(taken, HashSet.fromIterable(RESERVED_CIRCLE_SLUGS));

  return pipe(
    Array.range(1, HashSet.size(blocked) + 1),
    Array.map((suffix) => (suffix === 1 ? base : `${base}-${suffix}`)),
    Array.findFirst((slug) => !HashSet.has(blocked, slug)),
    Option.getOrElse(() => `${base}-${createId()}`),
  );
};

export const shownSkipReason = (reason: CircleSkipReason | null) =>
  pipe(
    Option.fromNullable(reason),
    Option.flatMap((proposed) => Array.findFirst(SKIP_REASON_ORDER, (shown) => shown === proposed)),
    Option.getOrElse(() => "user" as const),
  );

export const placementKey = (placement: CirclePlacement) =>
  placement.kind === "skipped"
    ? `skipped:${placement.reason}`
    : `${placement.kind}:${placement.key}`;

export const circleKeyOf = (placement: CirclePlacement) =>
  placement.kind === "skipped" ? Option.none() : Option.some(placement.key);

export const circleAt = (key: string): CirclePlacement => ({ kind: "circle", key });

export const foldAt = (key: string): CirclePlacement => ({ kind: "fold", key });

export const skippedAs = (reason: ShownSkipReason): CirclePlacement => ({
  kind: "skipped",
  reason,
});

export const newCircleGroup = (name: string): CircleDraftGroup => ({
  key: createId(),
  name: name.trim().slice(0, CIRCLE_NAME_MAX_LENGTH),
  emoji: DEFAULT_CIRCLE_EMOJI,
  included: true,
  isGeneral: false,
  reason: null,
  existingTeamId: null,
  origin: "user",
  visibility: "public",
  widened: NO_WIDENED,
  kind: null,
  asNew: null,
  notes: null,
});
