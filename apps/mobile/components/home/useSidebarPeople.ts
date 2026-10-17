import type { NamedPeopleSignal, PeopleSignal } from "@/components/peopleAll/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Duration, Option } from "effect";
import { useNow } from "@/components/calls/useNow";
import {
  hasHiddenNews,
  isPinned,
  PEOPLE_FADE_AFTER,
  PEOPLE_SHOW_ALL_MAX,
  PIN_ORDER,
  sidebarPeople,
} from "@/components/peopleAll/personRanking";
import { personSignalContext, personSignalOf } from "@/components/peopleAll/personSignals";
import { useMyMemberId } from "@/lib/member";
import { queriesSettled, settledKeyOf } from "./querySettled";
import { useFocusRanking } from "./useFrozenRanking";

const PERSON_SIGNALS_TICK_MS = Duration.toMillis(Duration.minutes(1));
const DAY_MS = Duration.toMillis(Duration.days(1));
const CO_ACTIVITY_WINDOW_MS = Duration.toMillis(Duration.days(14));

const isNamed = (signal: PeopleSignal): signal is NamedPeopleSignal => signal.person.user != null;

export const useSidebarPeople = () => {
  const viewerId = useMyMemberId();
  const now = useNow(PERSON_SIGNALS_TICK_MS);
  const day = Math.floor(now / DAY_MS) * DAY_MS;
  const [people, details] = useQuery(queries.people.myPeople());
  const [pairStates, pairDetails] = useQuery(queries.dmExtras.myPairStates({}));
  const [myPromises, myPromiseDetails] = useQuery(queries.dmExtras.myPromises({}));
  const [promisesToMe, toMeDetails] = useQuery(queries.dmExtras.promisesToMe({}));
  const [mentions, mentionDetails] = useQuery(
    queries.people.mentionedMeSince({ since: day - Duration.toMillis(PEOPLE_FADE_AFTER) }),
  );
  const coActivityOn = people.length > PEOPLE_SHOW_ALL_MAX;
  const [coActivity, coActivityDetails] = useQuery(
    coActivityOn && queries.people.circleCoActivity({ since: day - CO_ACTIVITY_WINDOW_MS }),
  );
  const context = personSignalContext({
    viewerId,
    pairStates,
    promises: [...myPromises, ...promisesToMe],
    mentions,
    coActivity: coActivity ?? [],
    now,
  });
  const signals = Array.filter(
    Array.map(people, (person) => personSignalOf(context, person)),
    isNamed,
  );
  const signalsById = new Map(Array.map(signals, (signal) => [signal.personId, signal] as const));
  const rosterKey = Array.map(
    signals,
    ({ personId, pinPosition, muted }) => `${personId}:${pinPosition}:${muted}`,
  ).join("|");
  const settledKey = settledKeyOf([
    pairDetails,
    myPromiseDetails,
    toMeDetails,
    mentionDetails,
    coActivityDetails,
  ]);
  const ranked = useFocusRanking(
    () => sidebarPeople({ signals, now, currentPersonId: undefined }),
    `${settledKey}|${rosterKey}`,
  );
  const loading = details.type === "unknown" && people.length === 0;
  const rankingSettled =
    !loading &&
    queriesSettled([
      pairDetails,
      myPromiseDetails,
      toMeDetails,
      mentionDetails,
      ...(coActivityOn ? [coActivityDetails] : []),
    ]);
  const active = Array.filterMap(ranked.active, ({ personId }) =>
    Option.fromNullable(signalsById.get(personId)),
  );

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return {
    signals,
    now,
    pinned: Array.sort(Array.filter(signals, isPinned), PIN_ORDER),
    active,
    hiddenNews: hasHiddenNews({ signals, shownIds: Array.map(active, ({ personId }) => personId) }),
    loading,
    failed: details.type === "error" && people.length === 0,
    rankingSettled,
    retry,
  };
};

export type SidebarPeople = ReturnType<typeof useSidebarPeople>;
