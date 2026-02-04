import { globalValue } from "effect/GlobalValue";
import type * as Registry from "@effect-atom/atom/Registry";
import type * as Atom from "@effect-atom/atom/Atom";

export const initialValuesSet = globalValue(
  "@effect-atom/atom-react/initialValuesSet",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  () => new WeakMap<Registry.Registry, WeakSet<Atom.Atom<any>>>(),
);
