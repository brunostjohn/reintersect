import { globalValue } from "effect/GlobalValue";
import * as Registry from "@effect-atom/atom/Registry";
import * as Atom from "@effect-atom/atom/Atom";

export interface AtomStore<A> {
  readonly subscribe: (f: () => void) => () => void;
  readonly snapshot: () => A;
  readonly getServerSnapshot: () => A;
}

export const storeRegistry = globalValue(
  "@effect-atom/atom-react/storeRegistry",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  () => new WeakMap<Registry.Registry, WeakMap<Atom.Atom<any>, AtomStore<any>>>(),
);
