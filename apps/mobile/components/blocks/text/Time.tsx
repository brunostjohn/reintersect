import type { TimeFormat } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { TimeAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, timeLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { Text as InlineText } from "react-native";
import { useBlockLive } from "@/components/blocks/core/live";
import { RELATIVE_TICK_MS, relativeClock } from "./clock";

const caughtUp = (current: number) => {
  const now = Date.now();

  return now - current >= RELATIVE_TICK_MS ? now : current;
};

const useNow = (ticking: boolean) => {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!ticking) return;

    setNow(caughtUp);

    return relativeClock.subscribe(() => setNow(Date.now()));
  }, [ticking]);

  return now;
};

export interface BlockTimeProps {
  readonly datetime: string;
  readonly format?: TimeFormat;
}

export const BlockTime = ({ datetime, format = "datetime" }: BlockTimeProps) => {
  const live = useBlockLive();
  const now = useNow(live && format === "relative");
  const time = Option.getOrUndefined(timeLabel({ datetime, format, now, hydrated: true }));

  return time ? <InlineText className="tabular-nums">{time.label}</InlineText> : null;
};

export const TimeNode = ({ node }: NodeRendererProps) =>
  Option.match(decodeAttrs(TimeAttrsSchema, node.attrs), {
    onNone: () => null,
    onSome: ({ datetime, format }) => <BlockTime datetime={datetime} format={format} />,
  });
