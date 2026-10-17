import type { Token, Tokens } from "marked";
import type { ReactNode } from "react";
import { LineStrut, useInlineBoxAlignment } from "@reintersect/tiptap/react-native";
import { Text as ContentText, cn } from "@reintersect/ui-react-native";
import { Text, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { FadeText } from "./FadeText";
import { isMathToken, isMdxToken } from "./lexer";
import { MdxInline } from "./MdxInline";
import { MATH_FONT_CLASS, readableMath } from "./mathText";

const NARROW_NO_BREAK_SPACE = "\u202F";
const WORD_JOINER = "\u2060";
const NO_BREAK_SPACE = "\u00A0";
const CODE_BREAK_POINTS = /([-/.])/gu;
const SPACES = / /gu;
const TRAILING_PUNCTUATION = /^[,.;:!?)\]}…]+/u;
const CODE_CHIP_MAX_LENGTH = 32;
const CODE_FONT_CLASS = "font-[Menlo] font-normal text-[15px]";
const CODE_SURFACE_STYLE = { borderCurve: "continuous" } as const;

const keepCodeTogether = (text: string) =>
  text.replace(CODE_BREAK_POINTS, `$1${WORD_JOINER}`).replace(SPACES, NO_BREAK_SPACE);

const isPlainText = (token: Token | undefined): token is Tokens.Text =>
  token?.type === "text" && !("tokens" in token && token.tokens);

interface InlineCodeProps {
  code: string;
  trail: string | undefined;
}

const InlineCode = ({ code, trail }: InlineCodeProps) => {
  const alignment = useInlineBoxAlignment();
  const [wraps, setWraps] = useRowOwnedState(false);

  if (wraps || code.length > CODE_CHIP_MAX_LENGTH)
    return (
      <Text>
        <Text className={cn("bg-muted", CODE_FONT_CLASS)}>
          {NARROW_NO_BREAK_SPACE}
          {keepCodeTogether(code)}
          {NARROW_NO_BREAK_SPACE}
        </Text>
        {trail}
      </Text>
    );

  return (
    <>
      <View className="shrink flex-row items-center" style={alignment.style}>
        <View className="shrink flex-row items-center px-1.5">
          <View
            pointerEvents="none"
            className="absolute inset-x-0 top-0.5 bottom-0.5 rounded-md border border-foreground/10 bg-muted/60"
            style={CODE_SURFACE_STYLE}
          />
          <LineStrut onTextLayout={alignment.onStrutLayout} />
          <ContentText
            className={cn("shrink text-primary", CODE_FONT_CLASS)}
            onTextLayout={({ nativeEvent }) => {
              if (nativeEvent.lines.length > 1) setWraps(true);
            }}
          >
            {code}
          </ContentText>
        </View>
        {trail === undefined ? null : <ContentText>{trail}</ContentText>}
      </View>
      {WORD_JOINER}
    </>
  );
};

const MARK_CLASSES: Readonly<Record<string, string>> = {
  strong: "font-semibold",
  em: "italic",
  del: "line-through",
};

type OpenLink = (href: string) => void;

interface InlineTokenOptions {
  token: Token;
  key: string;
  openLink: OpenLink;
}

const renderInlineToken = ({ token, key, openLink }: InlineTokenOptions): ReactNode => {
  if (isMdxToken(token)) return <MdxInline key={key} token={token} />;
  if (isMathToken(token))
    return (
      <Text key={key} className={MATH_FONT_CLASS}>
        {readableMath(token.text)}
      </Text>
    );
  const markClass = MARK_CLASSES[token.type];
  if (markClass !== undefined)
    return (
      <Text key={key} className={markClass}>
        {renderInline(("tokens" in token ? token.tokens : undefined) ?? [], openLink)}
      </Text>
    );
  switch (token.type) {
    case "link": {
      const safe = safeAgentLink(token.href);
      return (
        <Text
          key={key}
          className="underline"
          accessibilityRole={safe ? "link" : undefined}
          onPress={safe ? () => openLink(safe) : undefined}
        >
          {renderInline(token.tokens ?? [], openLink)}
        </Text>
      );
    }
    case "br":
      return <Text key={key}>{"\n"}</Text>;
    case "text":
      return (
        <Text key={key}>
          {token.tokens ? renderInline(token.tokens, openLink) : <FadeText text={token.text} />}
        </Text>
      );
    case "image":
    case "html":
    case "escape":
      return <Text key={key}>{token.text}</Text>;
    default:
      return null;
  }
};

const renderInline = (tokens: readonly Token[], openLink: OpenLink): ReactNode[] =>
  tokens.map((token, index) => {
    const key = `${token.type}-${index}`;
    const next = tokens[index + 1];

    if (token.type === "codespan")
      return (
        <InlineCode
          key={key}
          code={token.text}
          trail={isPlainText(next) ? next.text.match(TRAILING_PUNCTUATION)?.[0] : undefined}
        />
      );
    if (tokens[index - 1]?.type === "codespan" && isPlainText(token))
      return (
        <Text key={key}>
          <FadeText text={token.text.replace(TRAILING_PUNCTUATION, "")} />
        </Text>
      );
    return renderInlineToken({ token, key, openLink });
  });

export const MarkdownInline = ({ tokens }: { tokens: readonly Token[] }) => {
  const openLink = useOpenAgentLink();

  return <>{renderInline(tokens, openLink)}</>;
};
