import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { Array, Option } from "effect";
import { View } from "react-native";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { useHomeCatchUpState, useHomePrefetchContext } from "@/components/home/HomeListProvider";
import { ListError } from "@/components/ListError";
import { useListChangeAnimation } from "@/lib/animateListChange";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import { HomeAwayBrief } from "./HomeAwayBrief";
import { HomeNeedsYouLine } from "./HomeNeedsYouLine";
import { HomeSince } from "./HomeSince";
import { homeLineLikelyJobs } from "./homeLinePrefetch";
import { NEEDS_YOU_HREF } from "./homeNavigation";
import { homeTimeLabel } from "./homeTime";

const SKELETON_ROWS = ["w-2/3", "w-1/2", "w-3/5"];

const CatchUpSkeleton = () => (
  <View accessibilityState={{ busy: true }} className="gap-3 px-1">
    <Skeleton className="h-4 w-40" />
    {SKELETON_ROWS.map((width) => (
      <Skeleton key={width} className={cn("h-4", width)} />
    ))}
    <Skeleton className="mt-2 h-8 w-44 rounded-lg" />
  </View>
);

export const HomeCatchUp = () => {
  const z = useZero();
  const catchUp = useHomeCatchUpState();
  const prefetch = useHomePrefetchContext();
  const { brief, awayWindow, now } = catchUp;
  const briefShown = brief.shows && awayWindow !== null;
  const lines = briefShown
    ? Array.flatMap(brief.groups, (group) => group.lines)
    : catchUp.sinceLines;
  const hrefs = Array.filterMap(lines, ({ href }) => Option.fromNullable(href));

  usePrefetch(
    homeLineLikelyJobs({
      hrefs: catchUp.needsYou > 0 ? [...hrefs, NEEDS_YOU_HREF] : hrefs,
      context: prefetch,
    }),
    catchUp.settled && !catchUp.failed,
  );

  useListChangeAnimation(`${catchUp.settled}|${briefShown}`, true);

  if (catchUp.failed) {
    return (
      <ListError
        message={m.home_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: catchUp.retry }}
      />
    );
  }

  const caughtUp = () =>
    runReportedMutation(() => z.mutate(mutators.home.markCaughtUp({})), m.home_caught_up_failed());

  const sendFeedback = (useful: boolean) => {
    if (brief.brief === null) return;

    const { id } = brief.brief;

    runReportedMutation(
      () => z.mutate(mutators.brief.feedback({ id, useful })),
      m.home_brief_feedback_failed(),
    );
  };

  return (
    <View testID="homeCatchUp" className="gap-3 px-4 pt-5">
      {catchUp.settled ? null : <CatchUpSkeleton />}
      {catchUp.settled && brief.shows && awayWindow !== null ? (
        <HomeAwayBrief
          sinceLabel={m.home_brief_since({ when: homeTimeLabel(awayWindow.startedAt, now) })}
          ready={brief.ready}
          groups={brief.groups}
          useful={brief.brief?.useful ?? null}
          onCaughtUp={caughtUp}
          onFeedback={sendFeedback}
        />
      ) : null}
      {catchUp.settled && !briefShown ? (
        <HomeSince lines={catchUp.sinceLines} lookedAtLabel={homeTimeLabel(catchUp.since, now)} />
      ) : null}
      {catchUp.settled ? <HomeNeedsYouLine count={catchUp.needsYou} /> : null}
    </View>
  );
};
