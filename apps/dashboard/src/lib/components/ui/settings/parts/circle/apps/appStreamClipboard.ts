import { copyTextToClipboard } from "@reintersect/ui";

export const writePendingUrlToClipboard = (url: Promise<string>) => {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;

  if (typeof ClipboardItem === "undefined" || typeof clipboard?.write !== "function") {
    return url.then(copyTextToClipboard);
  }

  return clipboard.write([
    new ClipboardItem({
      "text/plain": url.then((resolved) => new Blob([resolved], { type: "text/plain" })),
    }),
  ]);
};
