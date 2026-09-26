import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { CustomEmojiPickerItem, CustomEmojiPickerSection } from "@reintersect/ui/emojiPicker";
import type { CustomEmojiCircle, WorkspaceEmojiSource } from "./types";
import { Array, Order, pipe } from "effect";

export const WORKSPACE_SECTION_ID = "workspace";

const CIRCLE_SECTION_FALLBACK_GLYPH = "⭕";

const BY_CIRCLE_NAME = Order.mapInput(Order.string, (circle: CustomEmojiCircle) =>
  circle.name.toLocaleLowerCase(),
);

const toPickerItem = ({ id, name, aliases, src, srcset, animated }: CustomEmojiRecord) => ({
  id,
  name,
  aliases,
  src,
  srcset,
  animated,
});

interface CircleSectionOptions {
  readonly circle: CustomEmojiCircle;
  readonly items: ReadonlyArray<CustomEmojiPickerItem>;
}

const circleSection = ({ circle, items }: CircleSectionOptions): CustomEmojiPickerSection => ({
  id: `circle:${circle.id}`,
  label: circle.name,
  icon: { kind: "emoji", glyph: circle.emoji ?? CIRCLE_SECTION_FALLBACK_GLYPH },
  source: { kind: "circle", teamId: circle.id },
  addable: true,
  items,
});

interface BuildCustomEmojiSectionsOptions {
  readonly offered: ReadonlyArray<CustomEmojiRecord>;
  readonly circles: ReadonlyArray<CustomEmojiCircle>;
  readonly workspace: WorkspaceEmojiSource;
  readonly currentTeamId: string | null;
}

export const buildCustomEmojiSections = ({
  offered,
  circles,
  workspace,
  currentTeamId,
}: BuildCustomEmojiSectionsOptions) => {
  const itemsFor = (teamId: string | null) =>
    pipe(
      offered,
      Array.filter((record) => record.teamId === teamId),
      Array.map(toPickerItem),
    );

  const workspaceSection: CustomEmojiPickerSection = {
    id: WORKSPACE_SECTION_ID,
    label: workspace.name,
    icon: {
      kind: "avatar",
      id: workspace.orgId ?? workspace.name,
      name: workspace.name,
      src: workspace.logoSrc,
      srcset: workspace.logoSrcset,
    },
    source: { kind: "workspace" },
    addable: true,
    items: itemsFor(null),
  };

  const [otherCircles, currentCircles] = Array.partition(
    circles,
    (circle) => circle.id === currentTeamId,
  );
  const circleSections = (group: ReadonlyArray<CustomEmojiCircle>) =>
    pipe(
      group,
      Array.map((circle) => circleSection({ circle, items: itemsFor(circle.id) })),
      Array.filter((section) => section.items.length > 0),
    );

  return pipe(
    circleSections(currentCircles),
    Array.append(workspaceSection),
    Array.appendAll(circleSections(Array.sort(otherCircles, BY_CIRCLE_NAME))),
  );
};
