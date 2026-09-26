const pointer = { down: false, subscribers: 0, listeners: null as AbortController | null };

const onDown = () => {
  pointer.down = true;
};

const onUp = () => {
  pointer.down = false;
};

export const isPointerDown = () => pointer.down;

export const trackPointer = () => {
  pointer.subscribers += 1;
  if (pointer.subscribers === 1) {
    pointer.listeners = new AbortController();
    const { signal } = pointer.listeners;
    document.addEventListener("pointerdown", onDown, { capture: true, signal });
    document.addEventListener("pointerup", onUp, { capture: true, signal });
    document.addEventListener("pointercancel", onUp, { capture: true, signal });
  }

  return () => {
    pointer.subscribers -= 1;
    if (pointer.subscribers > 0) return;

    pointer.listeners?.abort();
    pointer.listeners = null;
    pointer.down = false;
  };
};
