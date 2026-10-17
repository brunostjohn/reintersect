import type {
  ArrivalBaseline,
  ArrivalScan,
  ArrivedRow,
  RowArrival,
} from "@/components/chat/model/rowArrivals";
import type { ChatWindow } from "@/hooks/chat/types";
import { Array } from "effect";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { chatSends, wasSentHere } from "@/components/chat/model/chatSends";
import {
  animatedArrivals,
  arrivalBaseline,
  arrivalMotion,
  detectArrivals,
  rememberArrivals,
  rememberSentHere,
  sticksToEnd,
  unseenArrivals,
} from "@/components/chat/model/rowArrivals";

interface ChatArrivalsOptions<TRow> {
  readonly window: ChatWindow<TRow>;
  readonly isFocused: () => boolean;
  readonly onOwnArrival: () => void;
}

interface ArrivalPass {
  readonly scan: ArrivalScan;
  readonly fresh: ReadonlyArray<RowArrival>;
  readonly animated: ReadonlyArray<RowArrival>;
  readonly unseen: number;
}

interface UnseenCount {
  readonly generation: number;
  readonly count: number;
}

const NO_ARRIVED: ReadonlyMap<string, ArrivedRow> = new Map();
const NO_SENDS: ReadonlySet<string> = new Set();

export const useChatArrivals = <TRow>({
  window,
  isFocused,
  onOwnArrival,
}: ChatArrivalsOptions<TRow>) => {
  const { entries, generation, startProven, endProven, awayFromEnd, jumpToLatest } = window;
  const settled =
    window.status === "ready" && !(window.landing?.veiled ?? false) && !window.navigating;
  const baseline = useRef<ArrivalBaseline | null>(null);
  const arrived = useRef(NO_ARRIVED);
  const sentHere = useRef(NO_SENDS);
  const handled = useRef<ArrivalScan | null>(null);
  const latest = useRef({ onOwnArrival, endProven, settled, isFocused, jumpToLatest });
  const [unseen, setUnseen] = useState<UnseenCount>({ generation, count: 0 });

  useLayoutEffect(() => {
    latest.current = { onOwnArrival, endProven, settled, isFocused, jumpToLatest };
  });

  const scan = useMemo(
    (): ArrivalScan => ({
      generation,
      keys: Array.map(entries, ({ key }) => key),
      startProven,
      endProven,
      settled,
    }),
    [entries, generation, startProven, endProven, settled],
  );

  const pass = useMemo((): ArrivalPass => {
    const fresh = detectArrivals({ baseline: baseline.current, scan, isOwn: wasSentHere });

    return {
      scan,
      fresh,
      animated: animatedArrivals({ arrivals: fresh, away: awayFromEnd }),
      unseen: unseenArrivals({ arrivals: fresh, away: awayFromEnd }),
    };
  }, [scan, awayFromEnd]);

  useLayoutEffect(() => {
    if (handled.current === pass.scan) return;

    handled.current = pass.scan;
    baseline.current = arrivalBaseline(pass.scan);
    arrived.current = rememberArrivals({
      arrived: arrived.current,
      arrivals: pass.animated,
      at: Date.now(),
    });
    if (pass.unseen > 0) {
      setUnseen((current) => ({
        generation: pass.scan.generation,
        count: (current.generation === pass.scan.generation ? current.count : 0) + pass.unseen,
      }));
    }

    if (sticksToEnd({ arrivals: pass.fresh, sentHere: sentHere.current })) {
      latest.current.onOwnArrival();
    }
  }, [pass]);

  useLayoutEffect(() => {
    if (awayFromEnd) return;

    setUnseen((current) => (current.count === 0 ? current : { generation, count: 0 }));
  }, [awayFromEnd, generation]);

  useEffect(
    () =>
      chatSends.subscribe((messageId) => {
        const { isFocused: listFocused, settled: open, endProven: atLatest } = latest.current;
        if (!listFocused()) return;

        sentHere.current = rememberSentHere({ sent: sentHere.current, key: messageId });
        if (open && !atLatest) latest.current.jumpToLatest();
      }),
    [],
  );

  return {
    arrival: awayFromEnd ? null : (pass.animated.at(-1)?.key ?? null),
    unseen: unseen.generation === generation ? unseen.count : 0,
    motionOf: (key: string) =>
      arrivalMotion({ key, pending: pass.animated, arrived: arrived.current, now: Date.now() }),
  };
};
