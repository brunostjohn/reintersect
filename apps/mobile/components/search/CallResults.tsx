import type { CallSummaryDocumentKind } from "@reintersect/effect/types";
import type { LucideIcon } from "lucide-react-native";
import type { CallHit, SearchHitItem, SearchRowContext } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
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
import { Icon } from "@/components/native/Icon";
import { joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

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

export const recapParams = (hit: CallHit) => {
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

const speakerHeading = ({ speakerName, speakerProbable }: CallHit) =>
  speakerName !== null && speakerProbable
    ? m.calls_recap_voice_probably({ name: speakerName })
    : speakerName;

const dateTime = (timestampMs: number) =>
  new Date(timestampMs).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  });

interface CallResultRowProps {
  item: Extract<SearchHitItem, { kind: "call" }>;
  context: SearchRowContext;
}

export const CallResultRow = ({ item: { hit }, context }: CallResultRowProps) => {
  const snippet = matchedSnippet(hit, ["text"]);
  const callTitle = hit.title || m.palette_call_label();
  const isCall = hit.kind === "call";
  const circleName = context.circleNamesBySlug.get(hit.teamSlug);
  const momentHeading =
    hit.kind === "summary" && hit.summaryKind !== null
      ? SUMMARY_LABELS[hit.summaryKind]()
      : (speakerHeading(hit) ?? context.agentTitle);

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
        context.recordSearch({ postId: hit.postId, type: "post" });
        if (hit.id.startsWith(CALL_MIRROR_DOCUMENT_PREFIX)) {
          context.openMirror(hit);
          return;
        }
        if (context.openRecap) {
          context.openRecap(hit);
          return;
        }
        context.open.openPost(hit.postId);
      }}
    />
  );
};
