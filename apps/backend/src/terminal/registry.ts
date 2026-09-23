import type { TerminalAdmission, TerminalRegistryEntry } from "#terminal/types";
import { PANEL_TAB_LIMIT } from "@reintersect/zero/mutations";
import { Deferred, Effect, Either, HashMap, Option, Ref } from "effect";
import { TerminalCapacityError } from "#terminal/types";

export class TerminalRegistry extends Effect.Service<TerminalRegistry>()(
  "@reintersect/backend/terminal/TerminalRegistry",
  {
    effect: Effect.gen(function* () {
      const entries = yield* Ref.make(HashMap.empty<string, TerminalRegistryEntry>());

      const register = Effect.fn("terminal.registry.register")(function* (
        admission: TerminalAdmission,
      ) {
        const superseded = yield* Deferred.make<void>();
        const entry = { ...admission, superseded };

        const outcome = yield* Ref.modify(
          entries,
          (
            current,
          ): readonly [
            Either.Either<Option.Option<TerminalRegistryEntry>, TerminalCapacityError>,
            HashMap.HashMap<string, TerminalRegistryEntry>,
          ] => {
            const previous = HashMap.get(current, admission.tabId);
            const open = HashMap.size(
              HashMap.filter(
                current,
                ({ memberId, conversationId }) =>
                  memberId === admission.memberId && conversationId === admission.conversationId,
              ),
            );

            if (Option.isNone(previous) && open >= PANEL_TAB_LIMIT) {
              return [
                Either.left(new TerminalCapacityError({ message: "Too many open terminals" })),
                current,
              ] as const;
            }

            return [Either.right(previous), HashMap.set(current, admission.tabId, entry)] as const;
          },
        );
        const previous = yield* outcome;

        yield* Option.match(previous, {
          onNone: () => Effect.void,
          onSome: (replaced) => Deferred.succeed(replaced.superseded, undefined),
        });

        return superseded;
      });

      const unregister = ({ tabId, connectionId }: TerminalAdmission) =>
        Ref.update(entries, (current) =>
          HashMap.get(current, tabId).pipe(
            Option.filter((entry) => entry.connectionId === connectionId),
            Option.match({
              onNone: () => current,
              onSome: () => HashMap.remove(current, tabId),
            }),
          ),
        );

      return {
        admit: (admission: TerminalAdmission) =>
          Effect.acquireRelease(register(admission), () => unregister(admission)),
      };
    }),
  },
) {}
