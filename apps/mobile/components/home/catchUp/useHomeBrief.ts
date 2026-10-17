import type { AwayWindow } from "@reintersect/effect/schema";
import type { HomeCircles } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useEffect, useRef } from "react";
import { rowSettled } from "@/components/home/querySettled";
import { captureMobileEvent } from "@/lib/analytics";
import { briefGroupsOf, briefSentencesOf } from "./homeLines";
import { awayHoursOf } from "./homeTime";

interface HomeBriefOptions {
  readonly awayWindow: AwayWindow | null;
  readonly windowEndedAt: number | null;
  readonly circles: HomeCircles;
}

export const useHomeBrief = ({ awayWindow, windowEndedAt, circles }: HomeBriefOptions) => {
  const args = windowEndedAt !== null && { windowEndedAt };
  const [row, details] = useQuery(args && queries.home.brief(args));
  const shownBriefs = useRef(new Set<string>());
  const brief = row ?? null;
  const ready = brief?.status === "ready";
  const groups =
    brief !== null && ready ? briefGroupsOf(briefSentencesOf(brief.sentences), circles) : [];
  const sentences = Array.reduce(groups, 0, (total, group) => total + group.lines.length);
  const shows = awayWindow !== null && !(ready && sentences === 0);

  useEffect(() => {
    if (!(shows && ready) || brief === null || awayWindow === null) return;
    if (shownBriefs.current.has(brief.id)) return;

    shownBriefs.current.add(brief.id);
    captureMobileEvent("home_brief_shown", {
      away_hours: awayHoursOf(awayWindow),
      sentences,
      fallback: brief.fallback,
    });
  }, [shows, ready, brief, awayWindow, sentences]);

  return {
    brief,
    ready,
    groups,
    shows,
    settled: !args || rowSettled(row, details),
  };
};
