/// <reference types="jest" />

import type { JSONContent } from "@tiptap/core";
import type { NativeSyntheticEvent } from "react-native";
import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import type { FileAttachment } from "@/hooks/useFileAttachments";
import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { act, renderHook } from "@testing-library/react-native";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";
import { useRestorableDraft } from "./useRestorableDraft";

const mockSetValue = jest.fn();

jest.mock("@reintersect/tiptap/enriched", () => {
  const { Either } = jest.requireActual<typeof import("effect")>("effect");
  return { contentToEnrichedHtml: () => Either.right("<p>Sent</p>") };
});
jest.mock("@reintersect/tiptap/isomorphic", () => ({ plainTextFromContent: () => "Sent" }));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useMutation: () => ({ mutateAsync: jest.fn() }) }));
jest.mock("expo-document-picker", () => ({}));
jest.mock("expo-image-manipulator", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-sqlite/kv-store", () => ({}));
jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@/lib/effect/client", () => ({
  eq: { mutationOptions: (options: unknown) => options },
}));

const composer = {
  clear: jest.fn(),
  inputProps: {},
  ref: { current: { setValue: mockSetValue } },
} as unknown as EnrichedComposer;

const photo: ImageAttachment = {
  fileName: "photo.jpg",
  height: 10,
  localId: "photo",
  status: "uploaded",
  uploadId: "upload-photo",
  uri: "file:///photo.jpg",
  width: 10,
};

const newerPhoto: ImageAttachment = { ...photo, localId: "newer", uploadId: "upload-newer" };

const file: FileAttachment = {
  localId: "file",
  mimeType: "application/pdf",
  name: "notes.pdf",
  size: 1,
  status: "uploaded",
  uploadId: "upload-file",
  uri: "file:///notes.pdf",
};

const sentDoc: JSONContent = {
  content: [{ content: [{ text: "Sent", type: "text" }], type: "paragraph" }],
  type: "doc",
};

const useComposerHarness = () => {
  const images = useImageAttachments();
  const files = useFileAttachments();
  const draft = useRestorableDraft({ composer, files, images });
  return { draft, files, images };
};

const sendWithAttachments = () => {
  const harness = renderHook(useComposerHarness);
  act(() => {
    harness.result.current.images.restore([photo]);
    harness.result.current.files.restore([file]);
  });
  const restoreDraft = harness.result.current.draft.capture(sentDoc);
  act(() => harness.result.current.draft.clear());
  return { restoreDraft, result: harness.result };
};

const runRestore = (restoreDraft: () => boolean) => {
  const outcome = { restored: false };
  act(() => {
    outcome.restored = restoreDraft();
  });
  return outcome.restored;
};

describe("useRestorableDraft", () => {
  beforeEach(() => {
    mockSetValue.mockReset();
  });

  it("restores the text, photos and files of a rejected send into an empty composer", () => {
    const { restoreDraft, result } = sendWithAttachments();
    expect(result.current.images.attachments).toEqual([]);
    expect(result.current.files.files).toEqual([]);

    expect(runRestore(restoreDraft)).toBe(true);

    expect(mockSetValue).toHaveBeenCalledWith("<html><p>Sent</p></html>");
    expect(result.current.images.attachments).toEqual([photo]);
    expect(result.current.files.files).toEqual([file]);
  });

  it("keeps newer text typed after the send", () => {
    const { restoreDraft, result } = sendWithAttachments();
    act(() =>
      result.current.draft.onChangeText({
        nativeEvent: { value: "Newer" },
      } as unknown as NativeSyntheticEvent<{ value: string }>),
    );

    expect(runRestore(restoreDraft)).toBe(false);

    expect(mockSetValue).not.toHaveBeenCalled();
    expect(result.current.images.attachments).toEqual([]);
    expect(result.current.files.files).toEqual([]);
  });

  it("keeps a photo attached after the send", () => {
    const { restoreDraft, result } = sendWithAttachments();
    act(() => result.current.images.restore([newerPhoto]));

    expect(runRestore(restoreDraft)).toBe(false);

    expect(mockSetValue).not.toHaveBeenCalled();
    expect(result.current.images.attachments).toEqual([newerPhoto]);
    expect(result.current.files.files).toEqual([]);
  });

  it("restores only the first of two rejected sends", () => {
    const { restoreDraft, result } = sendWithAttachments();
    const restoreSecond = result.current.draft.capture(sentDoc);
    act(() => result.current.draft.clear());

    expect(runRestore(restoreDraft)).toBe(true);
    expect(runRestore(restoreSecond)).toBe(false);

    expect(mockSetValue).toHaveBeenCalledTimes(1);
    expect(result.current.images.attachments).toEqual([photo]);
  });

  it("never replaces attachments already in the composer", () => {
    const { result } = renderHook(useComposerHarness);
    act(() => {
      result.current.images.restore([photo]);
      result.current.files.restore([file]);
    });
    act(() => {
      result.current.images.restore([newerPhoto]);
      result.current.files.restore([{ ...file, localId: "newer" }]);
    });

    expect(result.current.images.attachments).toEqual([photo]);
    expect(result.current.files.files).toEqual([file]);
  });
});
