import { Either } from "effect";
import { useEffect, useRef, useState } from "react";

const SAVE_DEBOUNCE_MS = 500;

const noop = () => undefined;

export interface AutosaveOptions<Value> {
  readonly value: Value;
  readonly toDraft: (value: Value) => string;
  readonly parse: (draft: string) => Either.Either<Value, string>;
  readonly key: (value: Value) => string;
  readonly onSave: (value: Value) => void;
}

export const useAutosave = <Value>({
  value,
  toDraft,
  parse,
  key,
  onSave,
}: AutosaveOptions<Value>) => {
  const valueKey = key(value);
  const [draft, setDraft] = useState(() => toDraft(value));
  const [saved, setSaved] = useState(valueKey);
  const [seen, setSeen] = useState(valueKey);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState<string | undefined>(undefined);
  const flushOnUnmount = useRef<() => void>(noop);

  if (valueKey !== seen) {
    setSeen(valueKey);
    setSaved(valueKey);
    if (!focused) setDraft(toDraft(value));
  }

  const commit = () => {
    setPending(false);
    Either.match(parse(draft), {
      onLeft: setInvalid,
      onRight: (next) => {
        setInvalid(undefined);
        if (key(next) === saved) return;

        setSaved(key(next));
        onSave(next);
      },
    });
  };

  useEffect(() => {
    flushOnUnmount.current = pending ? commit : noop;
    if (!pending) return undefined;

    const timer = setTimeout(commit, SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  });

  useEffect(() => () => flushOnUnmount.current(), []);

  return {
    draft,
    invalid,
    onChangeText: (text: string) => {
      setDraft(text);
      setPending(true);
    },
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      commit();
    },
  };
};
