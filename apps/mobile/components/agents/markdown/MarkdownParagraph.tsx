import type { Token } from "marked";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { View } from "react-native";
import { MarkdownImage } from "./MarkdownImage";
import { MarkdownInline } from "./MarkdownInline";

type InlineRun = { kind: "image"; href: string; alt: string } | { kind: "text"; tokens: Token[] };

const inlineRuns = (tokens: readonly Token[]): InlineRun[] =>
  Array.isNonEmptyReadonlyArray(tokens)
    ? Array.groupWith(tokens, (left, right) => left.type !== "image" && right.type !== "image").map(
        (group): InlineRun => {
          const [head] = group;
          return head.type === "image"
            ? { kind: "image", href: head.href, alt: head.text }
            : { kind: "text", tokens: group };
        },
      )
    : [];

const hasText = (run: InlineRun) =>
  run.kind === "image" || run.tokens.some((token) => token.raw.trim().length > 0);

export const MarkdownParagraph = ({ tokens }: { tokens: readonly Token[] }) => {
  if (!tokens.some((token) => token.type === "image"))
    return (
      <Text>
        <MarkdownInline tokens={tokens} />
      </Text>
    );

  return (
    <View className="gap-2">
      {inlineRuns(tokens)
        .filter(hasText)
        .map((run, index) =>
          run.kind === "image" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: parsed inline tokens have no stable identity
            <MarkdownImage key={index} src={run.href} alt={run.alt} />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: parsed inline tokens have no stable identity
            <Text key={index}>
              <MarkdownInline tokens={run.tokens} />
            </Text>
          ),
        )}
    </View>
  );
};
