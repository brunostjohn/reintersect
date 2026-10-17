import type {
  CustomEmojiCircle,
  CustomEmojiItem,
  CustomEmojiSection,
  CustomEmojiWorkspace,
} from "./types";
import { Array, Order, pipe } from "effect";
import { entityImageUri, LARGE_EMOJI_RUNG } from "@/lib/apolloCdn";

export const WORKSPACE_SECTION_ID = "workspace";

const CIRCLE_SECTION_FALLBACK_GLYPH = "⭕";

const BY_CIRCLE_NAME = Order.mapInput(Order.string, (circle: CustomEmojiCircle) =>
  circle.name.toLocaleLowerCase(),
);

export interface CustomEmojiRowInput {
  readonly id: string;
  readonly name: string;
  readonly teamId?: string | null;
  readonly deletedAt?: number | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
  readonly aliases: ReadonlyArray<{ readonly name: string }>;
}

const toCustomEmojiItem = (row: CustomEmojiRowInput): CustomEmojiItem => ({
  id: row.id,
  name: row.name,
  aliases: Array.map(row.aliases, ({ name }) => name),
  teamId: row.teamId ?? null,
  uri: entityImageUri({
    image: row.image,
    imageTransformedAt: row.imageTransformedAt,
    context: "emoji",
    width: LARGE_EMOJI_RUNG,
  }),
});

interface OfferedCustomEmojiOptions {
  readonly rows: ReadonlyArray<CustomEmojiRowInput>;
  readonly circles: ReadonlyArray<CustomEmojiCircle>;
}

export const offeredCustomEmoji = ({ rows, circles }: OfferedCustomEmojiOptions) => {
  const memberOf = new Set(Array.map(circles, ({ id }) => id));

  return pipe(
    rows,
    Array.filter(
      (row) =>
        (row.deletedAt ?? null) === null &&
        (row.teamId === null || row.teamId === undefined || memberOf.has(row.teamId)),
    ),
    Array.map(toCustomEmojiItem),
  );
};

interface BuildCustomEmojiSectionsOptions {
  readonly offered: ReadonlyArray<CustomEmojiItem>;
  readonly circles: ReadonlyArray<CustomEmojiCircle>;
  readonly workspace: CustomEmojiWorkspace;
  readonly currentTeamId: string | null;
}

export const buildCustomEmojiSections = ({
  offered,
  circles,
  workspace,
  currentTeamId,
}: BuildCustomEmojiSectionsOptions) => {
  const itemsFor = (teamId: string | null) =>
    Array.filter(offered, (item) => item.teamId === teamId);

  const workspaceSection: CustomEmojiSection = {
    id: WORKSPACE_SECTION_ID,
    label: workspace.name,
    icon: {
      kind: "logo",
      id: workspace.id ?? workspace.name,
      name: workspace.name,
      uri: workspace.logoUri,
    },
    source: { kind: "workspace" },
    items: itemsFor(null),
  };

  const circleSections = (group: ReadonlyArray<CustomEmojiCircle>) =>
    pipe(
      group,
      Array.map(
        (circle): CustomEmojiSection => ({
          id: `circle:${circle.id}`,
          label: circle.name,
          icon: { kind: "emoji", glyph: circle.emoji ?? CIRCLE_SECTION_FALLBACK_GLYPH },
          source: { kind: "circle", slug: circle.slug },
          items: itemsFor(circle.id),
        }),
      ),
      Array.filter((section) => section.items.length > 0),
    );

  const [otherCircles, currentCircles] = Array.partition(
    circles,
    (circle) => circle.id === currentTeamId,
  );

  return pipe(
    circleSections(currentCircles),
    Array.append(workspaceSection),
    Array.appendAll(circleSections(Array.sort(otherCircles, BY_CIRCLE_NAME))),
  );
};
