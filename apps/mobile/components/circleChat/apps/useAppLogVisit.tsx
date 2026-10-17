import type { AppStream } from "@/components/circles/types";
import type { UnseenCount } from "./appLogVisit";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { APP_STREAM_MARK_SEEN_MAX_STREAMS } from "@reintersect/zero/mutations";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAppStreamUnseen } from "@/components/circles/appStreamUnseen";
import { runMutation } from "@/lib/runMutation";
import {
  markSeenStreams,
  unseenComplete,
  unseenTargetIds,
  unseenTotal,
  visitCount,
} from "./appLogVisit";

type CountReport = (id: string, count: UnseenCount) => void;

interface UnseenCounterProps {
  stream: AppStream;
  teamId: string;
  membershipCreatedAt: number;
  onCount: CountReport;
}

const UnseenCounter = ({ stream, teamId, membershipCreatedAt, onCount }: UnseenCounterProps) => {
  const { count, complete } = useAppStreamUnseen({
    stream,
    teamId,
    membershipCreatedAt,
    counted: true,
  });

  useEffect(() => {
    onCount(stream.id, { count, complete });
  }, [stream.id, count, complete, onCount]);

  return null;
};

interface AppLogVisitOptions {
  readonly teamId: string;
  readonly streams: ReadonlyArray<AppStream>;
  readonly membershipCreatedAt: number;
  readonly chosen: ReadonlyArray<string> | null;
  readonly throughActivityAt: number | null;
}

const useAppActive = () => {
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );

    return () => subscription.remove();
  }, []);

  return active;
};

export const useAppLogVisit = ({
  teamId,
  streams,
  membershipCreatedAt,
  chosen,
  throughActivityAt,
}: AppLogVisitOptions) => {
  const zero = useZero();
  const focused = useIsFocused();
  const active = useAppActive();
  const [counts, setCounts] = useState<ReadonlyMap<string, UnseenCount>>(new Map());
  const [baseline, setBaseline] = useState<ReadonlyMap<string, number> | null>(null);
  const [visited, setVisited] = useState<ReadonlySet<string>>(new Set());
  const marked = useRef<string | null>(null);
  const only = chosen?.length === 1 ? (chosen[0] ?? null) : null;
  const targetIds = unseenTargetIds({ streams, selectedStreamId: only });
  const targets = streams.filter((stream) => targetIds.includes(stream.id));
  const complete = unseenComplete({ targets: targetIds, counts });
  const pending = markSeenStreams({
    targets: targetIds,
    counts,
    chosen,
    max: APP_STREAM_MARK_SEEN_MAX_STREAMS,
  });
  const pendingKey = `${teamId}:${chosen?.join(",") ?? "all"}:${pending.join(",")}:${throughActivityAt}`;

  const onCount = useCallback<CountReport>((id, next) => {
    setCounts((current) => {
      const known = current.get(id);
      if (known?.count === next.count && known.complete === next.complete) return current;

      return new Map(current).set(id, next);
    });
  }, []);

  useEffect(() => {
    if (chosen === null || chosen.length === 0) return;

    setVisited((current) =>
      chosen.every((id) => current.has(id)) ? current : new Set([...current, ...chosen]),
    );
  }, [chosen]);

  useEffect(() => {
    if (baseline !== null || !complete) return;

    setBaseline(new Map([...counts].map(([id, { count }]) => [id, count] as const)));
  }, [baseline, complete, counts]);

  useEffect(() => {
    if (!(focused && active && complete) || throughActivityAt === null) return;
    if (pending.length === 0 || marked.current === pendingKey) return;

    marked.current = pendingKey;
    runMutation(
      zero.mutate(
        mutators.appStream.markSeen({
          teamId,
          streams: pending.map((appStreamId) => ({ appStreamId, id: createId() })),
          throughActivityAt: Math.floor(throughActivityAt),
        }),
      ),
      { silent: true },
    );
  }, [active, complete, focused, pending, pendingKey, teamId, throughActivityAt, zero]);

  return {
    complete,
    total: unseenTotal(targetIds, counts),
    countFor: (id: string) => visitCount({ id, visited, baseline, counts }),
    counters: targets.map((stream) => (
      <UnseenCounter
        key={stream.id}
        stream={stream}
        teamId={teamId}
        membershipCreatedAt={membershipCreatedAt}
        onCount={onCount}
      />
    )),
  };
};
