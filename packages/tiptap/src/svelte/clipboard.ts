export interface ClipboardPayload {
  html: string;
  text: string;
}

const getClipboard = (): Clipboard => {
  const clipboard = globalThis.navigator?.clipboard;
  if (!clipboard) throw new Error("The Clipboard API is not available");
  return clipboard;
};

/** Writes canonical HTML and plain text, with a plain-text fallback for older browsers. */
export const writeClipboardPayload = async (payload: ClipboardPayload): Promise<void> => {
  const clipboard = getClipboard();
  if (!(globalThis.ClipboardItem && clipboard.write)) {
    await clipboard.writeText(payload.text);
    return;
  }

  try {
    await clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([payload.html], { type: "text/html" }),
        "text/plain": new Blob([payload.text], { type: "text/plain" }),
      }),
    ]);
  } catch {
    await clipboard.writeText(payload.text);
  }
};
