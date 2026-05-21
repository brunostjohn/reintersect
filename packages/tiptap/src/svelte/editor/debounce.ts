interface DebouncedCallback {
  (): void;
  cancel: () => void;
}

// Rune's debounce has a svelte $state reference locally which prevents us from using it directly in tiptap's event handlers
// i.e.       editor.on("selectionUpdate", debouncedFn);
export const debounce = (callback: () => void, wait: number): DebouncedCallback => {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const debounced = () => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      timeout = null;
      callback();
    }, wait);
  };

  debounced.cancel = () => {
    if (!timeout) return;

    clearTimeout(timeout);
    timeout = null;
  };

  return debounced;
};
