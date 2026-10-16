import {
  INTEGRATION_BLOCK,
  type IntegrationBlockAttrs,
  integrationBlockText,
} from "@reintersect/tiptap/isomorphic";
import { copyTextToClipboard } from "@reintersect/ui";

const integrationBlockClipboardHtml = (attrs: IntegrationBlockAttrs) => {
  const element = document.createElement("div");

  element.setAttribute("data-type", INTEGRATION_BLOCK);
  element.setAttribute("data-block-id", attrs.blockId);
  element.setAttribute("data-app-id", attrs.appId);
  element.setAttribute("data-block-type", attrs.blockType);
  element.setAttribute("data-title", attrs.title);
  element.setAttribute("data-summary", attrs.summary);

  return element.outerHTML;
};

export const copyIntegrationBlock = async (attrs: IntegrationBlockAttrs) => {
  const text = integrationBlockText(attrs);

  if (typeof ClipboardItem === "undefined" || typeof navigator.clipboard?.write !== "function") {
    return await copyTextToClipboard(text);
  }

  return await navigator.clipboard.write([
    new ClipboardItem({
      "text/html": new Blob([integrationBlockClipboardHtml(attrs)], { type: "text/html" }),
      "text/plain": new Blob([text], { type: "text/plain" }),
    }),
  ]);
};
