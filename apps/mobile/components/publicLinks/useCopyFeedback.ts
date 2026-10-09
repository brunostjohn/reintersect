import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { haptics } from "@/lib/haptics";

const COPIED_DURATION = Duration.millis(1200);

interface CopiedState {
  readonly subject: string;
  readonly at: number;
}

export const useCopyFeedback = (subject: string) => {
  const [copiedState, setCopiedState] = useState<CopiedState | null>(null);

  useEffect(() => {
    if (copiedState === null) return undefined;

    const timer = setTimeout(() => setCopiedState(null), Duration.toMillis(COPIED_DURATION));

    return () => clearTimeout(timer);
  }, [copiedState]);

  const copy = (write: () => Promise<boolean>) =>
    void write().then((written) => {
      if (!written) return;

      haptics.success();
      AccessibilityInfo.announceForAccessibility(m.common_status_copied());
      setCopiedState({ subject, at: Date.now() });
    });

  return { copied: copiedState?.subject === subject, copy };
};
