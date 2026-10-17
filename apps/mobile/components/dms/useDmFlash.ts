import type { ChatRowFlash, ChatRowFlashKind } from "@/components/chat/rows/types";
import type { ChatLanded } from "@/hooks/chat/types";
import { useLayoutEffect, useRef, useState } from "react";

interface ExpectedFlash {
  readonly key: string;
  readonly kind: ChatRowFlashKind;
}

export const useDmFlash = (permalinkId: string | null) => {
  const [flash, setFlash] = useState<ChatRowFlash | null>(null);
  const expected = useRef<ExpectedFlash | null>(null);
  const permalink = useRef(permalinkId);

  useLayoutEffect(() => {
    permalink.current = permalinkId;
  });

  const expect = (key: string, kind: ChatRowFlashKind) => {
    expected.current = { key, kind };
  };

  const onLanded = ({ key, source }: ChatLanded) => {
    if (source === "unread") return;

    const pending = expected.current;
    expected.current = null;
    const kind = pending?.key === key ? pending.kind : null;
    const resolved = kind ?? (key === permalink.current ? "permalink" : null);
    if (resolved === null) return;

    setFlash((current) => ({ key, kind: resolved, id: (current?.id ?? 0) + 1 }));
  };

  return { flash, expect, onLanded };
};
