import type * as Atom from "@effect-atom/atom/Atom";
import type * as Registry from "@effect-atom/atom/Registry";
import { globalValue } from "effect/GlobalValue";

export const initialValuesSet = globalValue(
  "@effect-atom/atom-react/initialValuesSet",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  () => new WeakMap<Registry.Registry, WeakSet<Atom.Atom<any>>>(),
);
