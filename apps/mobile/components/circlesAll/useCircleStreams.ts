import type { QueryResultType } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, Record } from "effect";

export type CircleMenuStream = QueryResultType<typeof queries.appStreams.mine>[number];

export type CircleStreamsLookup = (teamId: string) => ReadonlyArray<CircleMenuStream>;

const NO_STREAMS: ReadonlyArray<CircleMenuStream> = [];

export const useCircleStreams = () => {
  const [streams] = useQuery(queries.appStreams.mine());
  const byTeam = Array.groupBy(streams, ({ teamId }) => teamId);

  const streamsOf: CircleStreamsLookup = (teamId) =>
    Record.get(byTeam, teamId).pipe(Option.getOrElse(() => NO_STREAMS));

  return streamsOf;
};
