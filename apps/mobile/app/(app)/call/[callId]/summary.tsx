import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { ConnectedRecapScreen } from "@/components/calls/recap/ConnectedRecapScreen";
import { RecapScreen } from "@/components/calls/recap/RecapScreen";
import { ReadyVeil } from "@/components/native/ReadyVeil";

const PaneParam = Schema.Literal("summary", "transcript", "chat");

const SourceParam = Schema.Literal(
  "card",
  "timeline",
  "notification",
  "citation",
  "search",
  "share",
);

const SegmentParam = Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative());

const MessageParam = Schema.NonEmptyTrimmedString;

const decodePane = Schema.decodeUnknownOption(PaneParam);

const decodeSource = Schema.decodeUnknownOption(SourceParam);

const decodeSegment = Schema.decodeUnknownOption(SegmentParam);

const decodeMessage = Schema.decodeUnknownOption(MessageParam);

export default function CallRecapScreen() {
  const { callId, pane, segment, message, source } = useLocalSearchParams<{
    callId: string;
    pane?: string;
    segment?: string;
    message?: string;
    source?: string;
  }>();
  const focusMessageId = Option.getOrUndefined(decodeMessage(message));
  const focusSeq = Option.getOrUndefined(decodeSegment(segment));
  const fallbackPane = focusMessageId === undefined ? "summary" : "chat";
  const initialPane = Option.getOrElse(decodePane(pane), () =>
    focusSeq === undefined ? fallbackPane : "transcript",
  );
  const [call, callDetails] = useQuery(queries.calls.byId({ callId }));
  const [mirror] = useQuery(queries.calls.mirrorById({ mirrorId: callId }));
  const deciding = call === undefined && mirror !== undefined && callDetails.type === "unknown";

  const screen = () => {
    if (deciding) return <View className="flex-1 bg-background" />;
    if (call === undefined && mirror !== undefined) {
      return (
        <ConnectedRecapScreen
          key={callId}
          mirror={mirror}
          source={Option.getOrUndefined(decodeSource(source))}
        />
      );
    }

    return (
      <RecapScreen
        key={callId}
        callId={callId}
        initialPane={initialPane}
        focusSeq={focusSeq}
        focusMessageId={focusMessageId}
        source={Option.getOrUndefined(decodeSource(source))}
      />
    );
  };

  return (
    <>
      {screen()}
      <ReadyVeil ready={!deciding} />
    </>
  );
}
