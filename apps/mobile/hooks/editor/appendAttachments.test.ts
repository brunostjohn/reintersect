import { analyzeMobileEditability } from "@reintersect/tiptap/enriched";
import { appendAttachments } from "./appendAttachments";

const savedDraft = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Draft body" }] },
    { type: "image", attrs: { id: "image-1", src: "/asset/image/image-1" } },
    { type: "file", attrs: { id: "file-1", title: "Report.pdf", size: 1024 } },
  ],
};

it("reopens a saved draft with image and file attachments and publishes without dropping them", () => {
  const reopened = analyzeMobileEditability(savedDraft);

  expect(reopened.editable).toBe(true);
  if (!reopened.editable) return;

  expect(reopened.trailingAttachments.map((node) => node.attrs?.id)).toEqual(["image-1", "file-1"]);
  expect(appendAttachments(reopened.body, reopened.trailingAttachments)).toEqual(savedDraft);
});
