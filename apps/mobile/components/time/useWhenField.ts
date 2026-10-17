import { Duration } from "effect";
import { useState } from "react";
import { parseWhen } from "./whenTime";

export interface UseWhenFieldOptions {
  readonly max: Duration.DurationInput;
  readonly now?: () => number;
  readonly initialText?: string;
}

export const useWhenField = ({ max, now = Date.now, initialText = "" }: UseWhenFieldOptions) => {
  const [text, setTextState] = useState(initialText);
  const [nowMs, setNowMs] = useState(now);

  const setText = (next: string) => {
    setNowMs(now());
    setTextState(next);
  };

  return {
    nowMs,
    setText,
    text,
    when: parseWhen(text, { maxMs: Duration.toMillis(max), now: nowMs }),
  };
};
