import type { DispatchNotice } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { DispatchFeedback } from "./types";
import { m } from "@reintersect/copy/messages";
import { linkHostname } from "@reintersect/effect/links";
import { dispatchFailureText, requestedUrlOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { CircleAlert, ExternalLink, Lock } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { TONE_CLASSES, useToneInk } from "./tones";
import { useBlockOpenLink } from "./useBlockOpenLink";

interface FeedbackState {
  readonly message?: DispatchNotice;
  readonly openUrl?: string;
}

const CLEARED: FeedbackState = {};

export const useDispatchFeedback = () => {
  const [state, setState] = useState(CLEARED);

  return useMemo(
    (): DispatchFeedback => ({
      message: state.message,
      openUrl: state.openUrl,
      clear: () => setState(CLEARED),
      fail: (text) => setState({ message: { tone: "danger", text } }),
      report: (outcome) =>
        setState({
          message:
            outcome.status === "failed"
              ? { tone: "danger", text: dispatchFailureText(outcome.reason) }
              : outcome.notice,
          openUrl: requestedUrlOf(outcome),
        }),
    }),
    [state],
  );
};

const NOTE_ICON_BOX = "h-[17px] justify-center";

const NOTE_TEXT = "min-w-0 flex-1 text-xs leading-[17px]";

const FootnoteMessage = ({ message }: { message: DispatchNotice }) => {
  const color = useToneInk(message.tone);

  return (
    <View accessibilityLiveRegion="polite" className="mt-2 min-w-0 flex-row items-start gap-1.5">
      {message.tone === "danger" ? (
        <View className={NOTE_ICON_BOX}>
          <Icon icon={CircleAlert} size={14} color={color} />
        </View>
      ) : null}
      <Text className={cn(NOTE_TEXT, TONE_CLASSES[message.tone].ink)}>{message.text}</Text>
    </View>
  );
};

const OpenUrlLink = ({ url }: { url: string }) => {
  const openLink = useBlockOpenLink();

  return (
    <Pressable
      accessibilityRole="link"
      className="mt-2 min-h-6 max-w-full flex-row items-center gap-1 self-start active:opacity-70"
      onPress={() => openLink(url)}
    >
      <Text className="shrink text-xs leading-[17px] text-foreground/85 underline">
        {m.integration_blocks_interactive_open_url({ host: linkHostname(url) })}
      </Text>
      <Icon icon={ExternalLink} size={12} tone="secondary" />
    </Pressable>
  );
};

export interface ControlFootnoteProps {
  readonly feedback?: DispatchFeedback;
  readonly reason?: string;
}

export const ControlFootnote = ({ feedback, reason }: ControlFootnoteProps) => (
  <>
    {reason ? (
      <View className="mt-2 min-w-0 flex-row items-start gap-1.5">
        <View className={NOTE_ICON_BOX}>
          <Icon icon={Lock} size={14} tone="secondary" />
        </View>
        <Text className={cn(NOTE_TEXT, TONE_CLASSES.neutral.ink)}>{reason}</Text>
      </View>
    ) : null}
    {feedback?.message ? <FootnoteMessage message={feedback.message} /> : null}
    {feedback?.openUrl ? <OpenUrlLink url={feedback.openUrl} /> : null}
  </>
);
