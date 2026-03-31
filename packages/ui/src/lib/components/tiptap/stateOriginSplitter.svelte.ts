import { untrack } from "svelte";

interface SplitterOptions<T> {
  originalGetter: () => T;
  originalSetter: (value: T) => void;
  onchange: (value: T) => void;
}

export const splitter = <T>({ originalGetter, originalSetter, onchange }: SplitterOptions<T>) => {
  let skip = false;

  $effect.pre(() => {
    const snapshot = $state.snapshot<T>(originalGetter());
    if (skip === true) {
      skip = false;
      return;
    }
    untrack(() => onchange(snapshot as T));
  });

  return {
    set: (newValue: T) => {
      originalSetter(newValue);
      if (!skip)
        queueMicrotask(() => {
          skip = false;
        });
      skip = true;
    },
  };
};
