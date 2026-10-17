import type { ComponentProps, ReactNode } from "react";
import type { EnrichedTextInputProps } from "react-native-enriched-html";
import type { ChatMentionScope } from "@/components/chat/model/mentionScope";
import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import type { ReintersectMentionSurface } from "@/hooks/editor/useReintersectMention";
import type { LinkSheetSession } from "./LinkSheet";
import type { ToolbarItem } from "./toolbarItems";
import { buildEnrichedInputTheme } from "@reintersect/tiptap/react-native";
import { hslWithAlpha, SANS_FONT_FAMILY, THEME } from "@reintersect/ui-react-native";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { EnrichedTextInput } from "react-native-enriched-html";
import Animated from "react-native-reanimated";
import { GlassSurface } from "@/components/GlassButton";
import { KeyboardBarAccessory, useKeyboardBarAccessory } from "@/components/KeyboardBar";
import { useMentionSuggestions } from "@/hooks/editor/useMentionSuggestions";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { activeEnrichedEditor } from "@/lib/activeEditor";
import { EnrichedToolbar } from "./EnrichedToolbar";
import { KeyboardAccessoryBar } from "./KeyboardAccessoryBar";
import { LinkSheet } from "./LinkSheet";
import { MentionSuggestions } from "./MentionSuggestions";

const RESTYLE_SETTLE_MS = 400;

const INPUT_TYPE = { fontFamily: SANS_FONT_FAMILY, fontSize: 16, lineHeight: 22 };

const SF_PRO_LINE_HEIGHT_EM = 1.1934;

const IOS_LEADING_ABOVE_GLYPHS =
  INPUT_TYPE.lineHeight - INPUT_TYPE.fontSize * SF_PRO_LINE_HEIGHT_EM;

const ENRICHED_LEADING_LIFT = {
  glass: Platform.OS === "ios" ? IOS_LEADING_ABOVE_GLYPHS / 2 : 0,
  plain: 0,
} as const;

const GLASS_RADIUS = 24;

const TOOLBAR_GAP = 8;
const TOOLBAR_ROW = 44;
const TOOLBAR_TAIL = 6;

export const FORMATTING_BAR_SPACE = TOOLBAR_GAP + TOOLBAR_ROW + TOOLBAR_TAIL;

const styles = StyleSheet.create({
  headerClip: {
    borderTopLeftRadius: GLASS_RADIUS,
    borderTopRightRadius: GLASS_RADIUS,
    overflow: "hidden",
  },
  mentionsAbove: {
    bottom: "100%",
    left: 0,
    position: "absolute",
    right: 0,
  },
  toolbarGap: {
    paddingTop: TOOLBAR_GAP,
  },
});

const MENTION_FILL_ALPHA = { dark: 0.2, light: 0.09 } as const;
const MENTION_TEXT_ALPHA = { dark: 0.92, light: 0.85 } as const;

const MENTION_OPEN_INPUT = {
  flexBasis: "auto",
  flexGrow: 0,
  flexShrink: 0,
  minHeight: 44,
} as const;

export interface EnrichedEditorProps {
  readonly composer: EnrichedComposer;
  readonly toolbarItems: readonly ToolbarItem[];
  readonly placeholder?: string;
  readonly testID?: string;
  readonly autoFocus?: boolean;
  readonly className?: string;
  readonly inputContainerStyle?: ComponentProps<typeof Animated.View>["style"];
  readonly surface?: "glass" | "plain";
  readonly leadingAccessory?: ReactNode;
  readonly trailingAccessory?: ReactNode;
  readonly toolbarWhenFocusedOnly?: boolean;
  readonly disabled?: boolean;
  readonly inputProps?: Partial<EnrichedTextInputProps>;
  readonly reintersectMention?: ReintersectMentionSurface;
  readonly mentionScope?: ChatMentionScope;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly after?: ReactNode;
  readonly onInputHeightChange?: (height: number) => void;
}

export const EnrichedEditor = ({
  composer,
  toolbarItems,
  placeholder,
  testID,
  autoFocus = false,
  className,
  inputContainerStyle,
  surface = "glass",
  leadingAccessory,
  trailingAccessory,
  toolbarWhenFocusedOnly = false,
  disabled = false,
  inputProps,
  reintersectMention,
  mentionScope,
  header,
  footer,
  after,
  onInputHeightChange,
}: EnrichedEditorProps) => {
  const scheme = useResolvedScheme();
  const uiTheme = useTheme();
  const { fontScale } = useWindowDimensions();
  const mentions = useMentionSuggestions({
    editorRef: composer.ref,
    reintersectSurface: reintersectMention,
    scope: mentionScope,
  });
  const [focused, setFocused] = useState(false);
  const keyboardBar = useKeyboardBarAccessory();
  const editorRef = composer.ref;

  const styledScheme = useRef(scheme);
  const restyleUntil = useRef(0);

  useLayoutEffect(() => {
    if (styledScheme.current === scheme) return;
    styledScheme.current = scheme;
    restyleUntil.current = Date.now() + RESTYLE_SETTLE_MS;
  }, [scheme]);

  useEffect(
    () => () => {
      if (activeEnrichedEditor.current === editorRef.current) {
        activeEnrichedEditor.current = null;
      }
    },
    [editorRef],
  );

  const [linkSession, setLinkSession] = useState<LinkSheetSession | null>(null);

  const theme = buildEnrichedInputTheme({ scheme });
  const htmlStyle = {
    ...theme.htmlStyle,
    mention: {
      backgroundColor: hslWithAlpha(THEME[scheme].foreground, MENTION_FILL_ALPHA[scheme]),
      color: hslWithAlpha(THEME[scheme].foreground, MENTION_TEXT_ALPHA[scheme]),
      textDecorationLine: "none" as const,
    },
  };

  const requestLink = () => {
    const selectionBeforeSheetBlur = { ...composer.selection.current };
    setLinkSession((previous) => ({
      context: selectionBeforeSheetBlur,
      key: (previous?.key ?? 0) + 1,
    }));
  };

  const submitLink = ({ text, url }: { text: string; url: string }) => {
    const context = linkSession?.context;
    if (!context) return;
    composer.ref.current?.setLink(context.start, context.end, text, url);
  };

  const showToolbar = !disabled && (!toolbarWhenFocusedOnly || focused);
  const leadingLift = ENRICHED_LEADING_LIFT[surface] * fontScale;

  const input = (
    <EnrichedTextInput
      ref={composer.ref}
      testID={testID}
      autoFocus={autoFocus}
      placeholder={placeholder}
      placeholderTextColor={theme.placeholderColor}
      cursorColor={uiTheme.foreground}
      selectionColor={uiTheme.foreground}
      htmlStyle={htmlStyle}
      style={{ ...theme.style, ...INPUT_TYPE, marginBottom: leadingLift, marginTop: -leadingLift }}
      {...composer.inputProps}
      {...mentions.mentionProps}
      {...inputProps}
      onChangeState={(event) => {
        if (Date.now() < restyleUntil.current) return;
        (inputProps?.onChangeState ?? composer.inputProps.onChangeState)?.(event);
      }}
      editable={!disabled}
      onFocus={(event) => {
        setFocused(true);
        mentions.prepare();
        activeEnrichedEditor.current = composer.ref.current;
        inputProps?.onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        if (activeEnrichedEditor.current === composer.ref.current) {
          activeEnrichedEditor.current = null;
        }
        inputProps?.onBlur?.(event);
      }}
    />
  );

  const mentionsOpen = mentions.active && !disabled;
  const mentionSuggestions = (
    <MentionSuggestions
      placement={surface === "glass" ? "above" : "below"}
      active={mentionsOpen}
      candidates={mentions.candidates}
      typeFilter={mentions.typeFilter}
      onChangeTypeFilter={mentions.setTypeFilter}
      onSelect={mentions.select}
    />
  );

  const toolbar = (
    <KeyboardAccessoryBar>
      <EnrichedToolbar
        items={toolbarItems}
        state={composer.toolbarState}
        editorRef={composer.ref}
        onRequestLink={requestLink}
      />
    </KeyboardAccessoryBar>
  );
  const docked = toolbarWhenFocusedOnly ? keyboardBar : null;

  return (
    <>
      {surface === "glass" ? (
        <View>
          <View pointerEvents="box-none" style={styles.mentionsAbove}>
            {mentionSuggestions}
          </View>
          <GlassSurface radius={GLASS_RADIUS} clipChildren={false}>
            <View style={styles.headerClip}>{header}</View>
            <View className="flex-row items-end gap-1 px-1.5 py-1.5">
              {leadingAccessory}
              <Animated.View
                className={className ?? "min-w-0 flex-1"}
                style={inputContainerStyle}
                onLayout={(event) => onInputHeightChange?.(event.nativeEvent.layout.height)}
              >
                {input}
              </Animated.View>
              {trailingAccessory}
            </View>
            {footer}
          </GlassSurface>
        </View>
      ) : (
        <Animated.View
          className={className}
          style={[inputContainerStyle, mentionsOpen ? MENTION_OPEN_INPUT : undefined]}
        >
          {input}
        </Animated.View>
      )}
      {surface === "plain" ? mentionSuggestions : null}
      {surface === "plain" && mentionsOpen ? <View className="flex-1" /> : null}
      {after}
      {docked === null ? null : (
        <KeyboardBarAccessory motion={docked} shown={showToolbar}>
          <View style={styles.toolbarGap}>{toolbar}</View>
        </KeyboardBarAccessory>
      )}
      {docked === null && showToolbar ? <View style={styles.toolbarGap}>{toolbar}</View> : null}
      <LinkSheet session={linkSession} onSubmit={submitLink} onClose={() => setLinkSession(null)} />
    </>
  );
};
