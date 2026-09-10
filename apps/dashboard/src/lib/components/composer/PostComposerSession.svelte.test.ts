// @vitest-environment jsdom

import type { KeyboardInset } from "@reintersect/ui";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostComposerSession from "./PostComposerSession.svelte";

const mocks = vi.hoisted(() => ({
  current: undefined as unknown,
  error: undefined as unknown,
  finalizeClose: vi.fn(),
  notFound: false,
  refetch: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { postDrafts: { byId: vi.fn() } },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    current: mocks.current,
    error: mocks.error,
    notFound: mocks.notFound,
    refetch: mocks.refetch,
  }),
}));
vi.mock("./PostComposerRuntime.svelte", () => ({ default: () => undefined }));

const props = () => ({
  circles: [],
  finalizeClose: mocks.finalizeClose,
  keyboardInset: {} as KeyboardInset,
  source: { type: "draft" as const, draftId: "draft-id" },
});

beforeEach(() => {
  mocks.current = undefined;
  mocks.error = undefined;
  mocks.notFound = false;
  vi.clearAllMocks();
});

afterEach(() => cleanup());

describe("PostComposerSession", () => {
  it("allows closing while a saved draft is loading", async () => {
    const { getByRole, getByTestId } = render(PostComposerSession, { props: props() });

    expect(getByTestId("savedDraftLoading")).toBeTruthy();
    await fireEvent.click(getByRole("button", { name: "Close composer" }));

    expect(mocks.finalizeClose).toHaveBeenCalledOnce();
  });

  it("allows closing after a saved draft load error", async () => {
    mocks.error = new Error("load failed");
    const { getByRole, getByText } = render(PostComposerSession, { props: props() });

    expect(getByText("This draft could not be loaded.")).toBeTruthy();
    await fireEvent.click(getByRole("button", { name: "Close composer" }));

    expect(mocks.finalizeClose).toHaveBeenCalledOnce();
  });
});
