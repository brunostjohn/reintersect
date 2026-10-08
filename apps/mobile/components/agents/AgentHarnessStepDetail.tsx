import type { ReactNode } from "react";
import type {
  HarnessAgentCallStep,
  HarnessMonitorStep,
  HarnessStepPart,
  HarnessSubagentStep,
  HarnessToolStep,
  HarnessWebSearchSource,
} from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { Pressable, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { AgentCodeOutput, AgentStoredOutput } from "@/components/agents/AgentStoredOutput";
import { detailStepSections } from "@/lib/agents/harnessDetailLabels";
import { stepErrorText } from "@/lib/agents/harnessStepLabels";
import { codeBlockOf, isStoredOutput } from "@/lib/agents/storedOutput";

export interface StoredOutputState {
  readonly failed: boolean;
  readonly onRetry: () => void;
}

interface SectionProps {
  label?: string;
  children: ReactNode;
}

const Section = ({ label, children }: SectionProps) => (
  <View className="gap-1">
    {label ? <Text className="text-caption1 text-muted-foreground">{label}</Text> : null}
    {children}
  </View>
);

const MarkdownSection = ({ label, content }: { label?: string; content: string }) => (
  <Section label={label}>
    <AgentMarkdown content={content} tone="secondary" />
  </Section>
);

export const TerminalLine = ({ text }: { text: string }) => (
  <View
    className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2"
    style={{ borderCurve: "continuous" }}
  >
    <Text selectable className="font-[Menlo] text-[12px] text-zinc-100 leading-5">
      {text}
    </Text>
  </View>
);

export const StepError = ({ text }: { text: string }) =>
  text === "" ? null : (
    <View className="rounded-lg border border-border bg-muted/30 px-3 py-2">
      <Text selectable className="font-[Menlo] text-caption1 text-muted-foreground">
        {text}
      </Text>
    </View>
  );

const Sources = ({ sources }: { sources: readonly HarnessWebSearchSource[] }) => {
  const openLink = useOpenAgentLink();

  return sources.map((source) => {
    const safe = safeAgentLink(source.url);

    return (
      <Pressable
        key={source.url}
        accessibilityRole="link"
        accessibilityState={{ disabled: !safe }}
        onPress={safe ? () => openLink(safe) : undefined}
        className="min-h-11 justify-center rounded-xl bg-muted px-3 py-2.5 active:opacity-60"
      >
        <Text numberOfLines={2} className="font-medium text-foreground text-subhead">
          {source.title ?? source.hostname}
        </Text>
        <Text numberOfLines={1} className="text-footnote text-muted-foreground">
          {source.hostname}
        </Text>
      </Pressable>
    );
  });
};

const OutputSection = ({ output, stored }: { output: unknown; stored?: StoredOutputState }) => {
  if (isStoredOutput(output) && stored !== undefined)
    return (
      <Section label={m.agents_activity_tool_call_output()}>
        <AgentStoredOutput output={output} failed={stored.failed} onRetry={stored.onRetry} />
      </Section>
    );

  return Option.match(codeBlockOf(output), {
    onNone: () => null,
    onSome: (block) => (
      <Section label={m.agents_activity_tool_call_output()}>
        <AgentCodeOutput block={block} />
      </Section>
    ),
  });
};

interface HarnessStepBodyProps {
  part: HarnessStepPart;
  stored?: StoredOutputState;
  actions?: ReactNode;
}

const SubagentBody = ({ step }: { step: HarnessSubagentStep }) => (
  <>
    {step.prompt?.trim() ? (
      <MarkdownSection label={m.agents_activity_subagent_brief()} content={step.prompt} />
    ) : null}
    {step.result?.trim() ? (
      <MarkdownSection label={m.agents_activity_subagent_result()} content={step.result} />
    ) : null}
  </>
);

const ToolBody = ({ step, stored }: { step: HarnessToolStep; stored?: StoredOutputState }) => (
  <>
    {Option.match(codeBlockOf(step.input), {
      onNone: () => null,
      onSome: (block) => (
        <Section label={m.common_labels_input()}>
          <AgentCodeOutput block={block} />
        </Section>
      ),
    })}
    <OutputSection output={step.output} stored={stored} />
  </>
);

const AgentCallBody = ({ step }: { step: HarnessAgentCallStep }) => {
  const [only] = step.targets;
  const reply = step.action === "wait" && step.targets.length === 1 ? only?.reply : undefined;

  return (
    <>
      {step.message ? (
        <MarkdownSection label={m.agents_activity_agent_call_message()} content={step.message} />
      ) : null}
      {reply ? (
        <MarkdownSection label={m.agents_activity_agent_call_reply()} content={reply} />
      ) : null}
    </>
  );
};

const watchedOf = ({ command, url }: HarnessMonitorStep) =>
  command === undefined ? url : `$ ${command}`;

const stepBody = ({ part, stored }: HarnessStepBodyProps): ReactNode => {
  const { step } = part;

  switch (step.kind) {
    case "subagent":
      return <SubagentBody step={step} />;
    case "backgroundCommand":
      return (
        <>
          {step.description?.trim() ? (
            <Text className="text-footnote text-muted-foreground">{step.description}</Text>
          ) : null}
          <TerminalLine text={`$ ${step.command}`} />
        </>
      );
    case "monitor": {
      const watched = watchedOf(step);

      return watched === undefined ? null : <TerminalLine text={watched} />;
    }
    case "webSearch":
      return <Sources sources={step.sources} />;
    case "tool":
      return <ToolBody step={step} stored={stored} />;
    case "agentCall":
      return <AgentCallBody step={step} />;
    default:
      return detailStepSections(step).map((section, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: sections are positional
        <MarkdownSection key={index} label={section.label} content={section.content} />
      ));
  }
};

const errorOf = (part: HarnessStepPart) =>
  stepErrorText(part) || (part.step.kind === "agentCall" ? (part.step.reason ?? "") : "");

export const hasHarnessStepBody = (part: HarnessStepPart) => {
  const { step } = part;

  if (errorOf(part) !== "") return true;

  switch (step.kind) {
    case "subagent":
      return Boolean(step.prompt?.trim() || step.result?.trim());
    case "backgroundCommand":
      return true;
    case "monitor":
      return Boolean(step.command || step.url);
    case "webSearch":
      return step.sources.length > 0;
    case "tool":
      return Option.isSome(codeBlockOf(step.input)) || step.output !== undefined;
    case "agentCall":
      return Boolean(step.message) || step.targets.some(({ reply }) => reply);
    default:
      return detailStepSections(step).length > 0;
  }
};

export const AgentHarnessStepBody = (props: HarnessStepBodyProps) => (
  <View className="gap-3">
    {stepBody(props)}
    <StepError text={errorOf(props.part)} />
    {props.actions}
  </View>
);
