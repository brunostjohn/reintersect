import type { CallSummaryDocumentKind } from "@reintersect/effect/types";
import type { LucideIcon } from "lucide-react-native";
import type { SearchResultsProps } from "@/components/search/types";
import type { HitOf } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import {
  Activity,
  AudioLines,
  CircleQuestionMark,
  GraduationCap,
  Handshake,
  Hash,
  Lightbulb,
  ListTodo,
  Megaphone,
  MessageSquareText,
  Phone,
  Pin,
  Quote,
  ScrollText,
  TriangleAlert,
} from "lucide-react-native";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { Icon } from "@/components/native/Icon";
import { joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { SearchSection } from "@/components/search/SearchSection";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

type CallHit = HitOf<"calls">;

const CALL_MIRROR_DOCUMENT_PREFIX = "callmirror_";

const SUMMARY_LABELS: Record<CallSummaryDocumentKind, () => string> = {
  overview: m.palette_row_call_summary_overview,
  nextStep: m.palette_row_call_summary_next_step,
  point: m.palette_row_call_summary_point,
  agreement: m.palette_row_call_summary_agreement,
  question: m.palette_row_call_summary_question,
  figure: m.palette_row_call_summary_figure,
  claim: m.palette_row_call_summary_claim,
  concern: m.palette_row_call_summary_concern,
  idea: m.palette_row_call_summary_idea,
  lesson: m.palette_row_call_summary_lesson,
  update: m.palette_row_call_summary_update,
  quote: m.palette_row_call_summary_quote,
};

const SUMMARY_ICONS: Record<CallSummaryDocumentKind, LucideIcon> = {
  overview: ScrollText,
  nextStep: ListTodo,
  point: Pin,
  agreement: Handshake,
  question: CircleQuestionMark,
  figure: Hash,
  claim: Megaphone,
  concern: TriangleAlert,
  idea: Lightbulb,
  lesson: GraduationCap,
  update: Activity,
  quote: Quote,
};

const CALL_ICONS: Record<CallHit["kind"], LucideIcon> = {
  call: Phone,
  turn: AudioLines,
  chat: MessageSquareText,
  summary: ScrollText,
};

const callIcon = (hit: CallHit) =>
  hit.kind === "summary" && hit.summaryKind !== null
    ? SUMMARY_ICONS[hit.summaryKind]
    : CALL_ICONS[hit.kind];

const recapParams = (hit: CallHit) => {
  if (hit.kind === "turn" && hit.segmentSeq !== null) {
    return {
      callId: hit.callId,
      pane: "transcript",
      segment: String(hit.segmentSeq),
      source: "search",
    };
  }
  if (hit.kind === "chat" && hit.messageId !== null) {
    return { callId: hit.callId, pane: "chat", message: hit.messageId, source: "search" };
  }

  return { callId: hit.callId, source: "search" };
};

const dateTime = (timestampMs: number) =>
  new Date(timestampMs).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  });

interface CallRowProps extends Pick<SearchResultsProps, "open" | "recordSearch"> {
  hit: CallHit;
  circleName: string | undefined;
  agentTitle: string;
  openRecap: ((hit: CallHit) => void) | undefined;
  openMirror: (hit: CallHit) => void;
}

const CallRow = ({
  hit,
  circleName,
  agentTitle,
  open,
  recordSearch,
  openRecap,
  openMirror,
}: CallRowProps) => {
  const snippet = matchedSnippet(hit, ["text"]);
  const callTitle = hit.title || m.palette_call_label();
  const isCall = hit.kind === "call";
  const momentHeading =
    hit.kind === "summary" && hit.summaryKind !== null
      ? SUMMARY_LABELS[hit.summaryKind]()
      : (hit.speakerName ?? agentTitle);

  return (
    <SearchRow
      title={highlightTokens({ text: isCall ? callTitle : momentHeading })}
      snippet={isCall ? snippet : (snippet ?? highlightTokens({ text: hit.text }))}
      subtitle={
        isCall
          ? joinContext([
              circleName ? m.palette_call_in_circle({ circleName }) : m.palette_call_label(),
              shortDate(hit.createdAt),
            ])
          : joinContext([
              callTitle,
              hit.kind === "chat" ? m.palette_row_call_chat() : undefined,
              circleName,
              dateTime(hit.createdAt),
            ])
      }
      leading={<Icon icon={callIcon(hit)} />}
      onPress={() => {
        recordSearch({ postId: hit.postId, type: "post" });
        if (hit.id.startsWith(CALL_MIRROR_DOCUMENT_PREFIX)) {
          openMirror(hit);
          return;
        }
        if (openRecap) {
          openRecap(hit);
          return;
        }
        open.openPost(hit.postId);
      }}
    />
  );
};

interface CallListProps extends Pick<SearchResultsProps, "open" | "recordSearch"> {
  hits: readonly CallHit[];
}

const CallList = ({ hits, open, recordSearch }: CallListProps) => {
  const router = useRouter();
  const callsEnabled = useCallsEnabled();
  const agentNoun = useAgentNoun();
  const openRecap = callsEnabled
    ? (hit: CallHit) =>
        router.push({ pathname: "/call/[callId]/summary", params: recapParams(hit) })
    : undefined;
  const openMirror = (hit: CallHit) =>
    router.push({ pathname: "/conversation/[id]", params: { call: hit.callId, id: hit.postId } });
  const [circles] = useQuery(queries.circles.myCircles());
  const circleNames = new Map(
    circles.flatMap(({ team }) => (team ? [[team.slug, team.name] as const] : [])),
  );

  return hits.map((hit) => (
    <CallRow
      key={hit.id}
      hit={hit}
      circleName={circleNames.get(hit.teamSlug)}
      agentTitle={agentNoun.title}
      open={open}
      recordSearch={recordSearch}
      openRecap={openRecap}
      openMirror={openMirror}
    />
  ));
};

export const CallResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  if (sections.calls.length === 0) return null;

  return (
    <SearchSection title={m.palette_category_calls()}>
      <CallList hits={sections.calls} open={open} recordSearch={recordSearch} />
    </SearchSection>
  );
};
