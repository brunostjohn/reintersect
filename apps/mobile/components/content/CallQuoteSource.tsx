import type { CallQuoteSource as CallQuoteSourceAttrs } from "@reintersect/tiptap/react-native";
import { useQuery } from "@reintersect/database/zero/react";
import {
  callQuoteSourceLine,
  QuoteSourceGlyph,
  QuoteSourceRow,
} from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";

const recapParams = (source: CallQuoteSourceAttrs, callId: string) => {
  if (source.kind === "call") {
    return { callId, pane: "transcript", segment: String(source.fromSeq), source: "citation" };
  }
  if (source.kind === "callMessage") {
    return { callId, pane: "chat", message: source.id, source: "citation" };
  }

  return { callId, source: "citation" };
};

export interface CallQuoteSourceProps {
  source: CallQuoteSourceAttrs;
}

export const CallQuoteSource = ({ source }: CallQuoteSourceProps) => {
  const router = useRouter();
  const callsEnabled = useCallsEnabled();
  const callId = source.kind === "callMessage" ? source.callId : source.id;
  const [call] = useQuery(queries.calls.reference({ callId }));
  const title = call?.title?.trim() || undefined;
  const hasRecap = callsEnabled && call?.status === "ended" && call.recapDeletedAt === null;
  const { icon, label } = callQuoteSourceLine(source, title);
  const openRecap = hasRecap
    ? () =>
        router.push({
          pathname: "/call/[callId]/summary",
          params: recapParams(source, callId),
        })
    : undefined;

  return (
    <QuoteSourceRow avatar={<QuoteSourceGlyph icon={icon} />} author={label} onPress={openRecap} />
  );
};
