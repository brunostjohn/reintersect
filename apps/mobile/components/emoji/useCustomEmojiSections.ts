import type { QueryResultType } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { CustomEmojiCircle } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { buildCustomEmojiSections, offeredCustomEmoji } from "./customEmojiSections";
import { hasCustomEmojiShortcode, resolveCustomEmojiShortcodes } from "./customEmojiShortcodes";

type CircleMemberships = QueryResultType<typeof queries.circles.myCircles>;

const circlesOf = (memberships: CircleMemberships) =>
  Array.filterMap(memberships, (membership) =>
    Option.map(
      Option.fromNullable(membership.team),
      (team): CustomEmojiCircle => ({
        id: team.id,
        name: team.name,
        slug: team.slug,
        emoji: team.emoji ?? null,
      }),
    ),
  );

const useOfferedCustomEmoji = (enabled: boolean) => {
  const [rows] = useQuery(enabled ? queries.customEmoji.workspace({}) : undefined);
  const [memberships] = useQuery(enabled ? queries.circles.myCircles() : undefined);
  const circles = circlesOf(memberships ?? []);

  return { circles, offered: offeredCustomEmoji({ rows: rows ?? [], circles }) };
};

const offeredNow = (zero: ReturnType<typeof useZero>) => {
  const rows = zero.materialize(queries.customEmoji.workspace({}));
  const memberships = zero.materialize(queries.circles.myCircles());
  const offered = offeredCustomEmoji({ rows: rows.data, circles: circlesOf(memberships.data) });

  rows.destroy();
  memberships.destroy();

  return offered;
};

export const useResolveCustomEmojiShortcodes = () => {
  const zero = useZero();

  return (content: JSONContent) =>
    hasCustomEmojiShortcode(content)
      ? resolveCustomEmojiShortcodes({ content, items: offeredNow(zero) })
      : content;
};

export interface CustomEmojiSectionsOptions {
  readonly enabled: boolean;
  readonly currentTeamId: string | null;
}

export const useCustomEmojiSections = ({ enabled, currentTeamId }: CustomEmojiSectionsOptions) => {
  const { circles, offered } = useOfferedCustomEmoji(enabled);
  const [organization] = useQuery(enabled ? queries.orgs.current() : undefined);

  if (!enabled) return [];

  return buildCustomEmojiSections({
    offered,
    circles,
    workspace: {
      id: organization?.id,
      name: organization?.name ?? m.common_labels_workspace(),
      logoUri: entityImageUri({
        image: organization?.logo,
        imageTransformedAt: organization?.imageTransformedAt,
        context: "avatar",
        width: avatarRung(16),
      }),
    },
    currentTeamId,
  });
};
