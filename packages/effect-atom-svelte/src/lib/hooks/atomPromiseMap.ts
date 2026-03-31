import type * as Atom from "@effect-atom/atom/Atom";
import { globalValue } from "effect/GlobalValue";

export const atomPromiseMap = globalValue("@effect-atom/atom-react/atomPromiseMap", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  suspendOnWaiting: new Map<Atom.Atom<any>, Promise<void>>(),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: new Map<Atom.Atom<any>, Promise<void>>(),
}));
