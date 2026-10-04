import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { useOrgPermissions } from "$lib/hooks";
import {
  conversionPhase,
  conversionPhaseChangeIn,
  pendingConversion,
} from "./conversionTransition";

const WORKSPACE_ADMIN_ROLES: ReadonlyArray<string> = ["owner", "admin"];

const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

export class ConversionTransitionState {
  #teamId = $state.raw<() => string | undefined>(() => undefined);
  #now = $state(Date.now());

  readonly #orgPermissions = useOrgPermissions();
  readonly #connectionQuery = useZeroQuery(() => {
    const teamId = this.#teamId();

    return teamId === undefined ? undefined : queries.connect.forCircle({ teamId });
  });

  readonly #admin = $derived(this.#orgPermissions.hasRole(WORKSPACE_ADMIN_ROLES));
  readonly #pending = $derived(
    Option.fromNullable(this.#connectionQuery.current).pipe(
      Option.flatMap(pendingConversion),
      Option.filter(() => this.#admin),
    ),
  );
  readonly #current = $derived(
    this.#pending.pipe(
      Option.map((pending) => ({
        ...pending,
        phase: conversionPhase({ endsAt: pending.endsAt, now: this.#now }),
      })),
      Option.filter(({ phase }) => phase !== "closed"),
      Option.getOrUndefined,
    ),
  );
  readonly #nextPhaseIn = $derived(
    Option.flatMap(this.#pending, ({ endsAt }) =>
      conversionPhaseChangeIn({ endsAt, now: this.#now }),
    ),
  );

  constructor(teamId: () => string | undefined) {
    this.#teamId = teamId;

    $effect(() =>
      Option.match(this.#nextPhaseIn, {
        onNone: () => undefined,
        onSome: (delay) => {
          const timer = setTimeout(
            () => {
              this.#now = Date.now();
            },
            Math.min(delay, MAX_TIMER_DELAY_MS),
          );

          return () => clearTimeout(timer);
        },
      }),
    );
  }

  get current() {
    return this.#current;
  }
}

export const useConversionTransition = (teamId: () => string | undefined) =>
  new ConversionTransitionState(teamId);
