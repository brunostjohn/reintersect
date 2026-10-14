import type { MentionImageResolver, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import type { FrecencyAdapter } from "$lib/search/frecency.svelte";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Order } from "effect";
import { resultKey } from "$lib/search/types";

interface DefaultMentionPerson {
  id: string;
  subtitle?: string | null;
  pinnedBy?: { position: string } | null;
  user?: {
    firstName?: string | null;
    image?: string | null;
    lastName?: string | null;
    name?: string | null;
  } | null;
}

interface DefaultMentionCircle {
  pinPosition?: string | null;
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

interface RankedDefaultMentionItemsOptions extends DefaultMentionItemsOptions {
  frecency: Pick<FrecencyAdapter, "scoreFor">;
}

interface MentionRank {
  readonly pin: string | null;
  readonly score: number;
}

const PINS_THEN_FRECENCY = Order.combineAll([
  Order.mapInput(Order.reverse(Order.boolean), ({ pin }: MentionRank) => pin !== null),
  Order.mapInput(Order.string, ({ pin }: MentionRank) => pin ?? ""),
  Order.mapInput(Order.reverse(Order.number), ({ score }: MentionRank) => score),
]);

const rankRows = <Row>(rows: ReadonlyArray<Row>, rankOf: (row: Row) => MentionRank) =>
  Array.map(
    Array.sort(
      Array.map(rows, (row) => ({ row, ...rankOf(row) })),
      PINS_THEN_FRECENCY,
    ),
    ({ row }) => row,
  );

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

export const getRankedDefaultMentionItems = ({
  circles,
  imageResolver,
  people,
  frecency,
}: RankedDefaultMentionItemsOptions) =>
  getDefaultMentionItems({
    imageResolver,
    people: rankRows(people, ({ id, pinnedBy }) => ({
      pin: pinnedBy?.position ?? null,
      score: frecency.scoreFor(resultKey("member", id), ""),
    })),
    circles: rankRows(circles, ({ team, pinPosition }) => ({
      pin: pinPosition ?? null,
      score: team ? frecency.scoreFor(resultKey("circle", team.id), "") : 0,
    })),
  });
