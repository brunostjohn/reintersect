import type { ReintersectAppManifest } from "./types";
import { Array, Option } from "effect";
import { manifestFinding } from "./manifestFinding";

export const commandOptionFindings = (manifest: ReintersectAppManifest) => {
  const kinds = Array.map(manifest.references, ({ kind }) => kind);

  return Array.flatMap(manifest.commands ?? [], (command, commandIndex) =>
    Array.filterMap(command.options, (option, optionIndex) => {
      const path = ["commands", commandIndex, "options", optionIndex];

      if ((option.type === "choice") !== (option.choices !== undefined)) {
        return Option.some(
          manifestFinding({
            reason: "command-option-choices",
            message: `Option "${option.name}" must declare choices exactly when its type is "choice"`,
            path: [...path, "choices"],
          }),
        );
      }
      if (
        (option.type === "appObject") !== (option.objectKind !== undefined) ||
        (option.objectKind !== undefined && !kinds.includes(option.objectKind))
      ) {
        return Option.some(
          manifestFinding({
            reason: "command-option-object-kind",
            message: `Option "${option.name}" must name one of the app's reference kinds exactly when its type is "appObject"`,
            path: [...path, "objectKind"],
          }),
        );
      }
      if (
        option.required &&
        command.options.slice(0, optionIndex).some((prior) => !prior.required)
      ) {
        return Option.some(
          manifestFinding({
            reason: "command-option-order",
            message: `Required option "${option.name}" must come before every optional option`,
            path,
          }),
        );
      }
      return Option.none();
    }),
  );
};
