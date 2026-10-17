import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { callsBlockCards } from "@/components/calls/callsBlockCards";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { usePostCalls } from "@/components/calls/usePostCalls";
import { ledgerEntries, postLinks } from "@/components/posts/postResourceRows";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useZeroConnection } from "@/hooks/useZeroConnection";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const summaryPart = (count: number, label: (count: number) => string) =>
  count > 0 ? Option.some(label(count)) : Option.none();

interface QueryDetails {
  readonly type: string;
}

const rowsSettled = (rows: ReadonlyArray<unknown> | undefined, details: QueryDetails) =>
  details.type !== "unknown" || (rows?.length ?? 0) > 0;

export const usePaneSectionsSettled = (post: Pick<Post, "id" | "teamId"> | undefined) => {
  const callsEnabled = useCallsEnabled();
  const { offline } = useZeroConnection();
  const target = post === undefined ? null : { postId: post.id, teamId: post.teamId };
  const [runs, runsDetails] = useQuery(target !== null && queries.ai.conversationsForPost(target));
  const [calls, callsDetails] = useQuery(
    target !== null && callsEnabled && queries.calls.forPost(target),
  );
  const [mirrors, mirrorsDetails] = useQuery(
    target !== null && callsEnabled && queries.calls.mirrorsForPost(target),
  );
  const callsSettled =
    !callsEnabled || (rowsSettled(calls, callsDetails) && rowsSettled(mirrors, mirrorsDetails));

  return offline || (rowsSettled(runs, runsDetails) && callsSettled);
};

interface PaneSectionCountsOptions {
  readonly post: Post;
  readonly teamSlug: string;
}

export const usePaneSectionCounts = ({ post, teamSlug }: PaneSectionCountsOptions) => {
  const memoryExtras = useFeatureFlagResult("memoryExtras", posthog);
  const extrasOn = dev || (memoryExtras?.variant ?? memoryExtras?.enabled) === true;
  const agentNoun = useAgentNoun();
  const calls = usePostCalls({ postId: post.id, teamId: post.teamId, teamSlug });
  const [runs] = useQuery(
    queries.ai.conversationsForPost({ postId: post.id, teamId: post.teamId }),
  );
  const resources = extrasOn ? ledgerEntries(post.resources, postLinks(post)).length : 0;
  const callCount = calls.enabled
    ? callsBlockCards({ calls: calls.calls, mirrors: calls.mirrors, nowMs: calls.nowMs }).length
    : 0;

  return Array.getSomes([
    summaryPart(resources, (count) => m.circle_chat_pane_summary_resources({ count })),
    summaryPart(runs?.length ?? 0, (count) =>
      m.circle_chat_pane_summary_runs({
        count,
        noun: agentNoun.lower,
        nounPlural: agentNoun.lowerPlural,
      }),
    ),
    summaryPart(callCount, (count) => m.calls_count_chip({ count })),
  ]);
};
