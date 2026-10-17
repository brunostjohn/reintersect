import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { formatLanguageLabel } from "@reintersect/tiptap/isomorphic/codeBlock";
import { highlightCode, MONO_FONT_CLASS } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { Text as InlineText, Pressable, ScrollView, View } from "react-native";
import { copyAgentText } from "@/components/agents/AgentMessageActions";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { MATH_FONT_CLASS, readableMath } from "./mathText";

const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  js: "javascript",
  jsx: "javascript",
  md: "markdown",
  py: "python",
  rs: "rust",
  sh: "bash",
  ts: "typescript",
  tsx: "typescript",
  yml: "yaml",
  zsh: "bash",
};

const TRAILING_LINE_BREAKS = /\n+$/u;

interface CodeShellProps {
  label: string;
  copyLabel: string;
  copyText: string;
  children: ReactNode;
}

const CodeShell = ({ label, copyLabel, copyText, children }: CodeShellProps) => {
  const feedback = useCopyFeedback(copyText);

  return (
    <View className="overflow-hidden rounded-xl bg-muted">
      <View className="z-10 h-9 flex-row items-center justify-between pr-1 pl-3">
        <Text className="text-caption1 text-muted-foreground" numberOfLines={1}>
          {label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copyLabel}
          hitSlop={4}
          onPress={guardMenuPress(() => feedback.copy(() => copyAgentText(copyText)))}
          className="size-8 items-center justify-center rounded-full active:bg-foreground/10"
        >
          <CopyFeedbackIcon copied={feedback.copied} size={15} tone="secondary" />
        </Pressable>
      </View>
      {children}
    </View>
  );
};

interface MarkdownCodeBlockProps {
  language: string | undefined;
  code: string;
}

export const MarkdownCodeBlock = ({ language, code }: MarkdownCodeBlockProps) => {
  const grammar = language?.trim().split(/\s+/)[0]?.toLowerCase() || null;
  const resolved = grammar === null ? null : (LANGUAGE_ALIASES[grammar] ?? grammar);
  const text = code.replace(TRAILING_LINE_BREAKS, "");
  const spans = useMemo(() => highlightCode(text, resolved), [text, resolved]);

  return (
    <CodeShell
      label={formatLanguageLabel(resolved)}
      copyLabel={m.editor_code_block_copy()}
      copyText={code}
    >
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="px-3 pb-3"
      >
        <Text className={cn("text-[14px] text-foreground leading-[22px]", MONO_FONT_CLASS)}>
          {spans
            ? spans.map((span, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: highlight spans have no stable identity
                <InlineText key={index} className={span.className}>
                  {span.text}
                </InlineText>
              ))
            : text}
        </Text>
      </ScrollView>
    </CodeShell>
  );
};

export const MathBlock = ({ text }: { text: string }) => (
  <CodeShell
    label={m.mobile_agents_markdown_math()}
    copyLabel={m.common_actions_copy()}
    copyText={text}
  >
    <ScrollView
      horizontal
      nestedScrollEnabled
      alwaysBounceHorizontal={false}
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="px-3 pb-3"
    >
      <Text className={MATH_FONT_CLASS}>{readableMath(text)}</Text>
    </ScrollView>
  </CodeShell>
);
