import type { CallSummary, SummaryLine } from "@/components/calls/callSummary";
import type { RecapDebriefNote } from "@/components/calls/recap/useRecapDebrief";
import type { CallPerson } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Text } from "@reintersect/ui-react-native";
import { Brain } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { firstCiteSeq, itemText, sectionTitle, summarySpine } from "@/components/calls/callSummary";
import { Icon } from "@/components/native/Icon";
import { useMyMemberId } from "@/lib/member";

const DUE_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const formatDue = (due: string) => DUE_FORMAT.format(Date.parse(`${due}T00:00:00Z`));

export interface SummaryCiteContext {
  citeTimes: ReadonlyMap<number, number>;
  annotations: ReadonlyMap<string, readonly RecapDebriefNote[]>;
  handles: ReadonlyMap<string, CallPerson>;
  probable: ReadonlySet<string>;
  onCite?: (seq: number) => void;
}

interface CiteChipProps {
  cites: readonly string[];
  context: SummaryCiteContext;
}

const CiteChip = ({ cites, context }: CiteChipProps) => {
  const seq = firstCiteSeq(cites);
  const startMs = seq === undefined ? undefined : context.citeTimes.get(seq);
  const { onCite } = context;

  if (seq === undefined || onCite === undefined) return null;

  const label =
    startMs === undefined
      ? m.calls_recap_refs({ count: cites.length })
      : formatVideoTimestamp(startMs);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={startMs === undefined ? label : m.calls_recap_cite_jump({ time: label })}
      onPress={() => onCite(seq)}
      hitSlop={10}
      className="self-start active:opacity-60"
    >
      <Text className="font-medium text-footnote text-muted-foreground tabular-nums">{label}</Text>
    </Pressable>
  );
};

interface OwnerLabelOptions {
  line: SummaryLine;
  handles: ReadonlyMap<string, CallPerson>;
  myMemberId: string;
  probable: boolean;
}

const ownerLabel = ({ line, handles, myMemberId, probable }: OwnerLabelOptions) => {
  if (line.owner === undefined) return undefined;

  const owner = line.owner === null ? undefined : handles.get(line.owner);

  if (owner === undefined) return m.calls_recap_unassigned();

  const name =
    owner.memberId === myMemberId ? m.calls_recap_owner_you({ name: owner.name }) : owner.name;

  return probable ? m.calls_recap_voice_probably({ name }) : name;
};

const LineRow = ({ line, context }: { line: SummaryLine; context: SummaryCiteContext }) => {
  const myMemberId = useMyMemberId();
  const probable = context.probable.has(line.key);
  const ownerName = ownerLabel({ line, handles: context.handles, myMemberId, probable });
  const notes = context.annotations.get(line.key) ?? [];

  return (
    <View className="flex-row gap-2.5 py-1.5">
      <View className="mt-[9px] size-1.5 rounded-full bg-tertiary" />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body">
          {ownerName === undefined ? null : (
            <Text className={probable ? "font-semibold text-muted-foreground" : "font-semibold"}>
              {`${ownerName}: `}
            </Text>
          )}
          {line.text}
          {line.due ? (
            <Text className="text-footnote text-muted-foreground tabular-nums">
              {` · ${m.calls_recap_due({ date: formatDue(line.due) })}`}
            </Text>
          ) : null}
        </Text>
        <CiteChip cites={line.cites} context={context} />
        {notes.map((note) => (
          <View key={note.key} className="flex-row gap-1.5 pt-0.5">
            <Icon icon={Brain} size={13} />
            <Text className="min-w-0 flex-1 text-footnote text-muted-foreground">{note.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const Section = ({
  title,
  lines,
  context,
}: {
  title: string;
  lines: readonly SummaryLine[];
  context: SummaryCiteContext;
}) => (
  <View className="mt-6 px-4">
    <Text
      accessibilityRole="header"
      className="mb-1 font-semibold text-footnote text-muted-foreground uppercase"
    >
      {title}
    </Text>
    {lines.map((line) => (
      <LineRow key={line.key} line={line} context={context} />
    ))}
  </View>
);

export interface RecapSummarySectionsProps {
  summary: CallSummary;
  context: SummaryCiteContext;
}

const topicSections = (summary: CallSummary) =>
  summary.topics.map((topic, topicIndex) => ({
    key: `t:${topicIndex}`,
    title: topic.title,
    lines: topic.items.map(
      (item, itemIndex): SummaryLine => ({
        key: `i:${topicIndex}:${itemIndex}`,
        text: itemText(item),
        cites: item.cites,
      }),
    ),
  }));

export const RecapSummarySections = ({ summary, context }: RecapSummarySectionsProps) => (
  <>
    {summarySpine(summary).map((section) => (
      <Section
        key={section.kind}
        title={sectionTitle(section.kind, summary.counterpart)}
        lines={section.lines}
        context={context}
      />
    ))}
    {topicSections(summary).map((topic) => (
      <Section key={topic.key} title={topic.title} lines={topic.lines} context={context} />
    ))}
  </>
);
