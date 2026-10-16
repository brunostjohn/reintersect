import type { AppSpec, PieceNeeds } from "./specTypes";
import { Array, Predicate, Record } from "effect";

const FAMILY_ENTRIES = {
  async: "@reintersect/sdk/app",
  effect: "@reintersect/sdk/effect/app",
} as const;

const familyOf = (piece: unknown) =>
  Predicate.hasProperty(piece, "~family") && piece["~family"] === "effect" ? "effect" : "async";

export const requireKind = (spec: AppSpec, piece: unknown, kind: string) => {
  if (!(Predicate.hasProperty(piece, "~kind") && piece["~kind"] === kind)) {
    throw new TypeError(
      `Expected a ${kind} from define${kind[0]?.toUpperCase()}${kind.slice(1)}().`,
    );
  }
  if (familyOf(piece) !== spec.options.family) {
    const entry = FAMILY_ENTRIES[spec.options.family];

    throw new TypeError(`This app comes from ${entry}: define its pieces with ${entry} too.`);
  }
};

export const admit = (spec: AppSpec, label: string, needs: PieceNeeds) => {
  Array.forEach(Record.keys(needs.env), (key) => {
    if (!Object.hasOwn(spec.options.env, key)) {
      throw new TypeError(`${label} reads env.${key}, which the app's env does not declare.`);
    }
  });
  if (needs.config !== undefined && spec.options.installConfig === undefined) {
    throw new TypeError(`${label} reads install config, but the app declares no installConfig.`);
  }
};

export const assertAbsent = (label: string, present: boolean) => {
  if (present) throw new TypeError(`${label} is already part of this app.`);
};
