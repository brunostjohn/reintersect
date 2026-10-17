import { Option, Schema } from "effect";
import { useLocalSearchParams } from "expo-router";
import { DmRecapScreen } from "@/components/calls/dm/DmRecapScreen";

const PaneParam = Schema.Literal("summary", "transcript", "chat");

const SegmentParam = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const MessageParam = Schema.NonEmptyTrimmedString;

const decodePane = Schema.decodeUnknownOption(PaneParam);

const decodeSegment = Schema.decodeUnknownOption(SegmentParam);

const decodeMessage = Schema.decodeUnknownOption(MessageParam);

export default function DmCallRecapRoute() {
  const { id, callId, pane, segment, message } = useLocalSearchParams<{
    id: string;
    callId: string;
    pane?: string;
    segment?: string;
    message?: string;
  }>();
  const focusMessageId = Option.getOrUndefined(decodeMessage(message));
  const focusSeq = Option.getOrUndefined(decodeSegment(segment));
  const fallbackPane = focusMessageId === undefined ? "summary" : "chat";
  const initialPane = Option.getOrElse(decodePane(pane), () =>
    focusSeq === undefined ? fallbackPane : "transcript",
  );

  return (
    <DmRecapScreen
      key={callId}
      partnerMemberId={id}
      callId={callId}
      initialPane={initialPane}
      focusSeq={focusSeq}
      focusMessageId={focusMessageId}
    />
  );
}
