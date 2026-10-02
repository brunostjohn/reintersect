import { copyTextToClipboard } from "@reintersect/ui";

export const writePendingTextToClipboard = (text: Promise<string>) => {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;

  if (typeof ClipboardItem === "undefined" || typeof clipboard?.write !== "function") {
    return text.then(copyTextToClipboard);
  }

  return clipboard.write([
    new ClipboardItem({
      "text/plain": text.then((resolved) => new Blob([resolved], { type: "text/plain" })),
    }),
  ]);
};
