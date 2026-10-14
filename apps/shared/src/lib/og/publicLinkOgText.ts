import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { PublicLinkOgTitle } from "./publicLinkTypes";
import { m } from "@reintersect/copy/messages";
import { Array, Option, String } from "effect";
import { connectCircleLabel } from "$lib/connectOg";

export interface TitleScale {
  readonly steps: ReadonlyArray<{ readonly characters: number; readonly size: number }>;
  readonly floor: number;
}

const WORKSPACE_BESIDE_CIRCLE_LIMIT = 18;

const ELLIPSIS = "…";

export const ogTitle = (text: string, { steps, floor }: TitleScale) => {
  const { length } = Array.fromIterable(text);

  return Option.match(
    Array.findFirst(steps, ({ characters }) => length <= characters),
    {
      onNone: (): PublicLinkOgTitle => ({ text, size: floor, balance: false }),
      onSome: ({ size }): PublicLinkOgTitle => ({ text, size, balance: true }),
    },
  );
};

export const nonEmpty = (text: string | null) =>
  Option.getOrNull(
    Option.filter(Option.map(Option.fromNullable(text), String.trim), String.isNonEmpty),
  );

const workspaceBesideCircle = (name: string) => {
  const characters = Array.fromIterable(name);

  if (characters.length <= WORKSPACE_BESIDE_CIRCLE_LIMIT) return name;

  return `${Array.join(Array.take(characters, WORKSPACE_BESIDE_CIRCLE_LIMIT - 1), "").trimEnd()}${ELLIPSIS}`;
};

export const workspaceWithCircle = ({
  workspace,
  circle,
}: Pick<PublicLinkEncoded, "workspace" | "circle">) =>
  Option.match(Option.fromNullable(circle), {
    onNone: () => workspace.name,
    onSome: ({ name, emoji }) =>
      m.public_links_viewer_workspace_circle({
        workspace: workspaceBesideCircle(workspace.name),
        circle: connectCircleLabel({ circleName: name, circleEmoji: emoji }),
      }),
  });
