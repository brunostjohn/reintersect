import type { ReintersectStoryData } from "./types";
import { Option } from "effect";
import { useReferenceDataAdapter } from "./dataAdapter";
import {
  storyOutsideLead,
  storyOutsideWaiters,
  storyPhaseLabel,
  storyWaitingMemberId,
  storyWaitingPersonIds,
  storyWaitsOnViewer,
} from "./storyReference";

export const useStoryPhase = (story: () => ReintersectStoryData | undefined) => {
  const data = useReferenceDataAdapter();
  const current = $derived(story());
  const viewerId = $derived(data?.selfMemberId);
  const waitingMemberId = $derived(
    current ? Option.getOrUndefined(storyWaitingMemberId({ story: current, viewerId })) : undefined,
  );
  const outsideIds = $derived(current ? storyWaitingPersonIds(current) : []);

  const waitingQuery = data?.useReintersectPerson?.(() =>
    waitingMemberId === undefined ? undefined : { memberId: waitingMemberId },
  );
  const outsideQuery = data?.useReintersectStoryWaitingPeople?.(() =>
    outsideIds.length === 0 ? undefined : { personIds: outsideIds },
  );
  const waitingPerson = $derived(
    waitingQuery?.current?.id === waitingMemberId ? waitingQuery?.current : undefined,
  );
  const outside = $derived(
    current ? storyOutsideWaiters({ story: current, people: outsideQuery?.current ?? [] }) : [],
  );
  const settled = $derived(
    (waitingMemberId === undefined ||
      waitingQuery === undefined ||
      waitingQuery.status !== "loading") &&
      (outsideIds.length === 0 || outsideQuery === undefined || outsideQuery.status !== "loading"),
  );
  const phaseOptions = $derived(
    current
      ? {
          story: current,
          viewerId,
          waitingName: Option.fromNullable(waitingPerson?.shortName),
          outside,
        }
      : undefined,
  );
  const label = $derived(phaseOptions ? storyPhaseLabel(phaseOptions) : undefined);
  const lead = $derived(
    phaseOptions ? Option.getOrUndefined(storyOutsideLead(phaseOptions)) : undefined,
  );
  const emphasized = $derived(
    current !== undefined &&
      (current.phaseSetByPerson || storyWaitsOnViewer({ story: current, viewerId })),
  );

  return {
    get settled() {
      return settled;
    },
    get label() {
      return label;
    },
    get lead() {
      return lead;
    },
    get emphasized() {
      return emphasized;
    },
  };
};
