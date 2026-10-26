import { useQuery } from "@reintersect/database/zero/react";
import { homeSinceEvents, queries } from "@reintersect/zero";
import { Array } from "effect";
import { listSettled } from "@/components/home/querySettled";
import { homeCirclesOf, sinceLineOf } from "./homeLines";

interface HomeSinceOptions {
  readonly enabled: boolean;
  readonly ready: boolean;
  readonly since: number;
  readonly until: number;
}

export const useHomeSince = ({ enabled, ready, since, until }: HomeSinceOptions) => {
  const args = ready && { since, until };
  const [statusChanges, statusDetails] = useQuery(args && queries.home.sinceStatusChanges(args));
  const [agentRuns, runDetails] = useQuery(args && queries.home.sinceAgentRuns(args));
  const [memberships] = useQuery(enabled && queries.circles.myCircles());
  const changes = statusChanges ?? [];
  const circles = homeCirclesOf([
    ...Array.map(memberships ?? [], ({ team }) => team),
    ...Array.map(changes, ({ team }) => team),
  ]);
  const events = homeSinceEvents({ statusChanges: changes, agentRuns: agentRuns ?? [], since });

  return {
    circles,
    lines: Array.map(events, (event) => sinceLineOf(event, circles)),
    settled:
      ready && listSettled(statusChanges, statusDetails) && listSettled(agentRuns, runDetails),
  };
};
