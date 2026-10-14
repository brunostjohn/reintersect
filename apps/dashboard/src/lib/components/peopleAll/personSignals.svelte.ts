import type { NamedPeopleSignal, PeopleMember, PeopleSignal } from "./types";
import { useInterval } from "@reintersect/ui";
import { queries } from "@reintersect/zero";
import { Array, Duration } from "effect";
import { page } from "$app/state";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { PEOPLE_FADE_AFTER, PEOPLE_SHOW_ALL_MAX } from "./personRanking";
import { personSignalContext, personSignalOf } from "./personSignals";

export const PERSON_SIGNALS_TICK = Duration.minutes(1);
export const PEOPLE_CO_ACTIVITY_WINDOW = Duration.days(14);

const DAY = Duration.toMillis(Duration.days(1));
const PERSON_ROUTE_PREFIX = "/(app)/people/[id]";

interface PersonSignalsOptions {
  readonly fill: boolean;
}

const isNamed = (signal: PeopleSignal): signal is NamedPeopleSignal => signal.person.user != null;

export class PersonSignalsState {
  readonly #auth = useAuthContext();
  #fill = $state(false);
  #now = $state(Date.now());
  readonly #day = $derived(Math.floor(this.#now / DAY) * DAY);
  readonly #people = useZeroQuery(() => queries.people.myPeople());
  readonly #pairStates = useZeroQuery(() => queries.dmExtras.myPairStates({}));
  readonly #myPromises = useZeroQuery(() => queries.dmExtras.myPromises({}));
  readonly #promisesToMe = useZeroQuery(() => queries.dmExtras.promisesToMe({}));
  readonly #mentions = useZeroQuery(() =>
    queries.people.mentionedMeSince({
      since: this.#day - Duration.toMillis(PEOPLE_FADE_AFTER),
    }),
  );
  readonly #coActivity = useZeroQuery(() =>
    this.#fill && (this.#people.current?.length ?? 0) > PEOPLE_SHOW_ALL_MAX
      ? queries.people.circleCoActivity({
          since: this.#day - Duration.toMillis(PEOPLE_CO_ACTIVITY_WINDOW),
        })
      : undefined,
  );

  readonly #context = $derived(
    personSignalContext({
      viewerId: this.#auth.memberId,
      pairStates: this.#pairStates.current ?? [],
      promises: [...(this.#myPromises.current ?? []), ...(this.#promisesToMe.current ?? [])],
      mentions: this.#mentions.current ?? [],
      coActivity: this.#coActivity.current ?? [],
      now: this.#now,
    }),
  );
  readonly #signals = $derived(
    Array.filter(
      Array.map(this.#people.current ?? [], (person) => personSignalOf(this.#context, person)),
      isNamed,
    ),
  );
  readonly #currentPersonId = $derived(
    page.route.id?.startsWith(PERSON_ROUTE_PREFIX) ? page.params.id : undefined,
  );
  readonly #settledKey = $derived(
    Array.map(
      [this.#pairStates, this.#myPromises, this.#promisesToMe, this.#mentions, this.#coActivity],
      ({ complete }) => (complete ? "1" : "0"),
    ).join(""),
  );

  constructor({ fill }: PersonSignalsOptions) {
    this.#fill = fill;

    useInterval(() => ({
      time: PERSON_SIGNALS_TICK,
      autoStart: true,
      execute: () => {
        this.#now = Date.now();
      },
    }));
  }

  get signals() {
    return this.#signals;
  }

  signalOf(person: PeopleMember) {
    const signal = personSignalOf(this.#context, person);

    return isNamed(signal) ? signal : undefined;
  }

  get now() {
    return this.#now;
  }

  get currentPersonId() {
    return this.#currentPersonId;
  }

  get settledKey() {
    return this.#settledKey;
  }

  get loading() {
    return this.#people.loading;
  }

  get incompleteWithData() {
    return this.#people.incompleteWithData;
  }

  get notFound() {
    return this.#people.notFound;
  }

  get error() {
    return this.#people.error;
  }

  refetch() {
    this.#people.refetch();
  }
}

export const usePersonSignals = (options: PersonSignalsOptions) => new PersonSignalsState(options);
