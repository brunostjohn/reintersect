import type { AppSpec } from "#app/specTypes";
import { Array, HashSet, Option, pipe } from "effect";
import { errorFinding } from "./findings";
import { KNOWN_ICONS } from "./trees";

interface IconUse {
  readonly owner: string;
  readonly icon: string;
}

const iconUses = (spec: AppSpec): ReadonlyArray<IconUse> => [
  ...Array.filterMap(spec.blocks, ({ icon, type }) =>
    Option.map(Option.fromNullable(icon), (name) => ({ owner: `Block "${type}"`, icon: name })),
  ),
  ...Array.filterMap(spec.messageActions, ({ icon, id }) =>
    Option.map(Option.fromNullable(icon), (name) => ({
      owner: `Message action "${id}"`,
      icon: name,
    })),
  ),
];

export const iconFindings = (spec: AppSpec) =>
  pipe(
    iconUses(spec),
    Array.filter(({ icon }) => !HashSet.has(KNOWN_ICONS, icon)),
    Array.map(({ icon, owner }) =>
      errorFinding({
        code: "icon-unknown",
        message: `${owner} uses the icon "${icon}", which Reintersect doesn't render.`,
        hint: "Pick an icon from the IconName list in @reintersect/sdk/components.",
      }),
    ),
  );
