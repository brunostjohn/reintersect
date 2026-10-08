import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AgentFreeTextRow, AgentReplyRow } from "@/components/agents/AgentChoiceRows";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const ANSWER_ECHO_MS = 220;

type MultiChoicePart = Extract<AgentUIMessage["parts"][number], { type: "tool-multiChoice" }>;
type MultiChoiceOutput = ClientTools["multiChoice"]["output"];
type Selection =
  | { selected: "reply"; reply: string }
  | { selected: "userTyped"; answer: string }
  | { selected: "skipped" };

export interface AgentMultiChoiceCardProps {
  part: MultiChoicePart;
  onAnswer: (output: MultiChoiceOutput, resume: boolean) => Promise<void>;
}

interface HeaderButtonProps {
  label: string;
  icon: typeof X;
  disabled: boolean;
  onPress: () => void;
}

const HeaderButton = ({ label, icon, disabled, onPress }: HeaderButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    hitSlop={4}
    onPress={onPress}
    className="size-8 items-center justify-center rounded-full active:bg-accent"
    style={{ opacity: disabled ? 0.4 : 1 }}
  >
    <Icon icon={icon} size={17} tone="secondary" />
  </Pressable>
);

export const AgentMultiChoiceCard = ({ part, onAnswer }: AgentMultiChoiceCardProps) => {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<ReadonlyMap<number, Selection>>(new Map());
  const [drafts, setDrafts] = useState<ReadonlyMap<number, string>>(new Map());
  const [resolving, setResolving] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [failed, setFailed] = useState(false);
  const questions = part.input?.questions ?? [];
  const question = questions[index];
  const answer = answers.get(index);
  const draft = drafts.get(index) ?? "";
  const otherOpen = questions.some((_, position) => position !== index && !answers.has(position));

  const finalize = async (resolved: ReadonlyMap<number, Selection>) => {
    const output = {
      answers: questions.map((item, position) => ({
        question: item?.title ?? "",
        ...(resolved.get(position) ?? { selected: "skipped" as const }),
      })),
    } as MultiChoiceOutput;
    setResolving(true);
    setFailed(false);
    try {
      await onAnswer(
        output,
        output.answers.some((item) => item.selected !== "skipped"),
      );
    } catch (error) {
      captureException(error);
      setFailed(true);
      setResolving(false);
    }
  };

  const resolve = async (selection: Selection) => {
    if (resolving || advancing) return;
    haptics.select();
    const next = new Map(answers).set(index, selection);
    setAnswers(next);
    const open = questions.findIndex((_, position) => !next.has(position));
    if (open === -1) return finalize(next);
    setAdvancing(true);
    await new Promise((settle) => setTimeout(settle, ANSWER_ECHO_MS));
    setIndex(open);
    setAdvancing(false);
  };

  const pillLabel = () => {
    if (draft.trim()) return otherOpen ? m.common_actions_next() : m.common_actions_done();
    if (answer?.selected === "skipped") return m.common_status_skipped();
    return m.agents_multi_choice_skip();
  };

  if (!question?.title || part.state !== "input-available") return null;

  const closeButton = (
    <HeaderButton
      label={m.agents_multi_choice_skip_all()}
      icon={X}
      disabled={resolving}
      onPress={() => void finalize(answers)}
    />
  );
  const paged = questions.length > 1;

  return (
    <View className="gap-1 p-2">
      {paged ? (
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center">
            <HeaderButton
              label={m.agents_multi_choice_previous_question()}
              icon={ChevronLeft}
              disabled={advancing || index === 0}
              onPress={() => setIndex(index - 1)}
            />
            <Text className="text-footnote text-muted-foreground tabular-nums">
              {m.common_counts_position({ current: index + 1, total: questions.length })}
            </Text>
            <HeaderButton
              label={m.agents_multi_choice_next_question()}
              icon={ChevronRight}
              disabled={advancing || index === questions.length - 1}
              onPress={() => setIndex(index + 1)}
            />
          </View>
          {closeButton}
        </View>
      ) : null}
      <View className={cn("flex-row items-start gap-3 px-2 pb-1", paged ? "pt-0" : "pt-1.5")}>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-semibold text-[17px] leading-[22px]">{question.title}</Text>
          {question.subtitle ? (
            <Text className="text-[15px] text-muted-foreground leading-[20px]">
              {question.subtitle}
            </Text>
          ) : null}
        </View>
        {paged ? null : <View className="-mr-1">{closeButton}</View>}
      </View>
      {(question.replies ?? []).flatMap((reply, replyIndex) =>
        reply?.reply
          ? [
              <AgentReplyRow
                key={reply.reply}
                position={replyIndex + 1}
                reply={reply.reply}
                subtitle={reply.replySubtitle}
                recommended={reply.recommended === true}
                selected={answer?.selected === "reply" && answer.reply === reply.reply}
                disabled={resolving || advancing}
                onPress={() => void resolve({ selected: "reply", reply: reply.reply ?? "" })}
              />,
            ]
          : [],
      )}
      <AgentFreeTextRow
        key={index}
        draft={draft}
        pillLabel={pillLabel()}
        skipping={!draft.trim()}
        highlighted={answer?.selected === "userTyped" || answer?.selected === "skipped"}
        disabled={resolving}
        onDraftChange={(value) => {
          setDrafts(new Map(drafts).set(index, value));
          setAnswers(new Map([...answers].filter(([position]) => position !== index)));
        }}
        onCommit={() => {
          const typed = draft.trim();
          void resolve(typed ? { selected: "userTyped", answer: typed } : { selected: "skipped" });
        }}
      />
      {failed ? (
        <Text accessibilityRole="alert" className="px-2 pb-1 text-destructive text-footnote">
          {m.mobile_agent_client_tool_failed()}
        </Text>
      ) : null}
    </View>
  );
};
