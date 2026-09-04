import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet, flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { pendingAttachmentPreviews } from "$lib/components/agents/model/pendingAttachmentPreviews.svelte";
import PendingSendProvider from "./PendingSendProvider.svelte";

const mocks = vi.hoisted(() => ({ pending: new Map<string, object>() }));
const auth = $state({ memberId: "member-one", orgId: "org-one" });

vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => auth }));
vi.mock("$lib/components/agents/hooks/pendingSendContext.svelte", () => ({
  providePendingSendContext: () => mocks.pending,
}));
afterEach(() => {
  cleanup();
  mocks.pending.clear();
  pendingAttachmentPreviews.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

test("scope changes remove receipts and release their private previews", () => {
  render(PendingSendProvider, {
    children: createRawSnippet(() => ({ render: () => "<span></span>" })),
  });
  flushSync();
  mocks.pending.set("message-one", {});

  auth.memberId = "member-two";
  flushSync();

  expect(mocks.pending.size).toBe(0);
});

test("app layout teardown clears receipts rather than leaking them to a later login", () => {
  const mounted = render(PendingSendProvider, {
    children: createRawSnippet(() => ({ render: () => "<span></span>" })),
  });
  flushSync();
  mocks.pending.set("message-two", {});
  mounted.unmount();

  expect(mocks.pending.size).toBe(0);
});

test("auth scope cleanup releases accepted previews that no longer have pending receipts", () => {
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class PreviewURL extends URL {
      static revokeObjectURL = revoke;
    },
  );
  render(PendingSendProvider, {
    children: createRawSnippet(() => ({ render: () => "<span></span>" })),
  });
  flushSync();
  pendingAttachmentPreviews.hold("already-accepted", [
    {
      fileUploadId: "file-one",
      fileName: "photo.png",
      mimeType: "image/png",
      fileSize: 128,
      previewUrl: "blob:accepted",
    },
  ]);
  expect(mocks.pending.size).toBe(0);

  auth.orgId = "org-two";
  flushSync();

  expect(pendingAttachmentPreviews.read("already-accepted")).toEqual([]);
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:accepted");
});
