import { m } from "@reintersect/copy/messages";

const SECOND_MS = 1000;

export interface ChainSentenceFacts {
  readonly durationMs?: number;
  readonly usedApps: readonly string[];
  readonly totalCalls: number;
  readonly webSearchCalls: number;
  readonly connectedApps: readonly string[];
  readonly questionCount: number;
  readonly subagentCount: number;
}

export const formatDuration = (durationMs: number) => {
  const seconds = Math.max(1, Math.floor(durationMs / SECOND_MS));

  if (seconds < 60) return m.common_time_seconds_compact({ seconds });

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return remainder === 0
    ? m.common_time_minutes_compact({ minutes })
    : m.common_time_minutes_seconds_compact({ minutes, seconds: remainder });
};

export const formatWorkingLabel = (elapsedMs: number | undefined) =>
  elapsedMs === undefined || elapsedMs < SECOND_MS
    ? m.common_status_working()
    : m.common_labels_label_with_duration({
        label: m.common_status_working(),
        duration: formatDuration(elapsedMs),
      });

const lowerFirst = (value: string) => `${value.slice(0, 1).toLowerCase()}${value.slice(1)}`;

const capitalize = (sentence: string) =>
  `${sentence.slice(0, 1).toUpperCase()}${sentence.slice(1)}`;

export const formatNameList = (names: readonly string[]) => {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) {
    return m.agents_activity_name_list_pair({ first: names[0] ?? "", second: names[1] ?? "" });
  }

  return m.agents_activity_name_list_many({
    leading: names.slice(0, -1).join(", "),
    last: names.at(-1) ?? "",
  });
};

const usedClause = (facts: ChainSentenceFacts, explicitSingleCount: boolean) => {
  const { usedApps, totalCalls } = facts;

  if (usedApps.length > 1) {
    return m.agents_activity_summary_used_apps_across({
      names: formatNameList(usedApps),
      totalCalls,
    });
  }

  const app = usedApps[0] ?? "";

  if (totalCalls > 1) return m.agents_activity_summary_used_app_times({ app, totalCalls });

  return explicitSingleCount
    ? m.agents_activity_summary_used_app_once({ app })
    : m.agents_activity_summary_used_app({ app });
};

const appClauses = (facts: ChainSentenceFacts, explicitSingleCount = false) => {
  const { usedApps, totalCalls, connectedApps } = facts;
  const [connected] = connectedApps;

  if (connectedApps.length === 1 && usedApps.length === 1 && connected === usedApps[0]) {
    return [
      m.agents_activity_summary_connected_then_used({ app: connected ?? "", count: totalCalls }),
    ];
  }

  return [
    ...(connectedApps.length > 0
      ? [m.agents_activity_summary_connected_apps({ names: formatNameList(connectedApps) })]
      : []),
    ...(usedApps.length > 0 ? [usedClause(facts, explicitSingleCount)] : []),
  ];
};

const questionClause = (count: number) =>
  count > 0 ? [m.agents_activity_summary_asked_you_questions({ count })] : [];

const subagentClause = (count: number) =>
  count > 0 ? [m.agents_activity_summary_ran_subagents({ count })] : [];

const joinClauses = (clauses: readonly string[]) => {
  if (clauses.length < 3) return clauses.join(", ");

  return m.agents_activity_name_list_many({
    leading: clauses.slice(0, -1).join(", "),
    last: clauses.at(-1) ?? "",
  });
};

const webSearchSentence = (count: number) =>
  count === 1
    ? m.agents_activity_web_searched_once()
    : m.agents_activity_web_searched_times({ totalCalls: count });

const hasDuration = (durationMs: number | undefined): durationMs is number =>
  durationMs !== undefined && durationMs > 0;

const webSearchSummary = (facts: ChainSentenceFacts, done: string) => {
  const leading = hasDuration(facts.durationMs)
    ? m.agents_activity_summary_done_for_sentence({
        done,
        duration: formatDuration(facts.durationMs),
      })
    : undefined;
  const trailing = [
    ...subagentClause(facts.subagentCount),
    ...appClauses(facts, true),
    ...questionClause(facts.questionCount),
  ];

  return [
    leading,
    webSearchSentence(facts.webSearchCalls),
    trailing.length > 0 ? `${capitalize(joinClauses(trailing))}.` : undefined,
  ]
    .filter((sentence) => sentence !== undefined)
    .join(" ");
};

export const chainSummarySentence = (facts: ChainSentenceFacts, done: string) => {
  if (facts.webSearchCalls > 0) return webSearchSummary(facts, done);

  const clauses = [
    ...(hasDuration(facts.durationMs)
      ? [
          m.agents_activity_summary_done_for_clause({
            done: lowerFirst(done),
            duration: formatDuration(facts.durationMs),
          }),
        ]
      : []),
    ...subagentClause(facts.subagentCount),
    ...appClauses(facts),
    ...questionClause(facts.questionCount),
  ];

  if (clauses.length === 0) return m.agents_activity_summary_done_on_it({ done });

  return `${capitalize(joinClauses(clauses))}.`;
};
