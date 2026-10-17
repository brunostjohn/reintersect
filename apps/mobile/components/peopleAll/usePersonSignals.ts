import type { NamedPeopleSignal, PeopleMember, PeopleSignal } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Duration } from "effect";
import { useNow } from "@/components/calls/useNow";
import { useMyMemberId } from "@/lib/member";
import { PEOPLE_FADE_AFTER } from "./personRanking";
import { personSignalContext, personSignalOf } from "./personSignals";

const PERSON_SIGNALS_TICK_MS = Duration.toMillis(Duration.minutes(1));
const DAY_MS = Duration.toMillis(Duration.days(1));

const isNamed = (signal: PeopleSignal): signal is NamedPeopleSignal => signal.person.user != null;

export const usePersonSignals = () => {
  const viewerId = useMyMemberId();
  const now = useNow(PERSON_SIGNALS_TICK_MS);
  const day = Math.floor(now / DAY_MS) * DAY_MS;
  const [people, details] = useQuery(queries.people.myPeople());
  const [pairStates] = useQuery(queries.dmExtras.myPairStates({}));
  const [myPromises] = useQuery(queries.dmExtras.myPromises({}));
  const [promisesToMe] = useQuery(queries.dmExtras.promisesToMe({}));
  const [mentions] = useQuery(
    queries.people.mentionedMeSince({ since: day - Duration.toMillis(PEOPLE_FADE_AFTER) }),
  );
  const context = personSignalContext({
    viewerId,
    pairStates,
    promises: [...myPromises, ...promisesToMe],
    mentions,
    coActivity: [],
    now,
  });

  const signalOf = (person: PeopleMember) => {
    const signal = personSignalOf(context, person);

    return isNamed(signal) ? signal : undefined;
  };

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return {
    signals: Array.filter(
      Array.map(people, (person) => personSignalOf(context, person)),
      isNamed,
    ),
    signalOf,
    now,
    loading: details.type === "unknown" && people.length === 0,
    failed: details.type === "error" && people.length === 0,
    retry,
  };
};

export type PersonSignals = ReturnType<typeof usePersonSignals>;
