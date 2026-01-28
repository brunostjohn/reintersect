import { Atom } from "@effect-atom/atom";
import { Effect } from "effect";

export class TheNumber extends Effect.Service<TheNumber>()("TheNumber", {
  succeed: { n: 42 as number },
}) {}
export const runtime = Atom.runtime(TheNumber.Default);
export const numberAtom = runtime.atom(TheNumber.use((_) => Effect.succeed(_.n)));
