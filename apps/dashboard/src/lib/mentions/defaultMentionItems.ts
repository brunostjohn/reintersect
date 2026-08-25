import type { MentionImageResolver, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import { userDisplayName } from "@reintersect/effect/clientUtils";

interface DefaultMentionPerson {
  id: string;
  subtitle?: string | null;
  user?: {
    firstName?: string | null;
    image?: string | null;
    lastName?: string | null;
    name?: string | null;
  } | null;
}

interface DefaultMentionCircle {
  team?: {
    emoji?: string | null;
    id: string;
    image?: string | null;
    name: string;
  } | null;
}

interface DefaultMentionItemsOptions {
  circles: ReadonlyArray<DefaultMentionCircle>;
  imageResolver: MentionImageResolver;
  people: ReadonlyArray<DefaultMentionPerson>;
}

export const getDefaultMentionItems = ({
  circles,
  imageResolver,
  people,
}: DefaultMentionItemsOptions): MentionSuggestionItem[] => [
  ...people.flatMap(({ id, subtitle, user }) => {
    const displayName = userDisplayName(user, "");

    if (!displayName) return [];

    return [
      {
        id,
        type: "person" as const,
        text: displayName,
        imageUrl: imageResolver(user?.image) ?? null,
        subtitle: subtitle ?? null,
      },
    ];
  }),
  ...circles.flatMap(({ team }) =>
    team
      ? [
          {
            id: team.id,
            type: "circle" as const,
            text: team.name,
            imageUrl: imageResolver(team.image) ?? null,
            emoji: team.emoji ?? null,
          },
        ]
      : [],
  ),
];
