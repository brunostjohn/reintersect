import type { HomeCardFailedView } from "./HomeCardFailed.svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomeCardFailed from "./HomeCardFailed.svelte";

const failedView = (overrides: Partial<HomeCardFailedView>): HomeCardFailedView => ({
  kind: "failed",
  provider: "discord",
  stage: "messages",
  code: null,
  messages: 0,
  ...overrides,
});

const handlers = () => ({
  onRetry: vi.fn(),
  onStartOver: vi.fn(),
  onAddBot: vi.fn(),
  onUploadExport: vi.fn(),
});

const renderCard = (view: HomeCardFailedView, spies: ReturnType<typeof handlers>) =>
  render(HomeCardFailed, {
    view,
    needsReconnect: false,
    retrying: false,
    startingOver: false,
    ...spies,
  });

afterEach(cleanup);

describe("HomeCardFailed", () => {
  it.each(["botRemoved", "missingPermissions"] as const)(
    "adds the bot again after %s",
    async (code) => {
      const spies = handlers();

      renderCard(failedView({ code }), spies);

      await fireEvent.click(screen.getByRole("button", { name: "Add the bot again" }));

      expect(spies.onAddBot).toHaveBeenCalledOnce();
      expect(spies.onRetry).not.toHaveBeenCalled();
    },
  );

  it("asks for a new export when the export kept its formatting", async () => {
    const spies = handlers();

    renderCard(failedView({ stage: "export", code: "exportMarkdownRendered" }), spies);

    expect(screen.getByText("--markdown false").tagName).toBe("CODE");

    await fireEvent.click(screen.getByRole("button", { name: "Upload a new export" }));

    expect(spies.onUploadExport).toHaveBeenCalledOnce();
  });

  it("connects Slack again when its access was removed", async () => {
    const spies = handlers();

    renderCard(failedView({ provider: "slack", stage: "files", code: "authRevoked" }), spies);

    await fireEvent.click(screen.getByRole("button", { name: "Connect Slack again" }));

    expect(spies.onStartOver).toHaveBeenCalledOnce();
    expect(spies.onRetry).not.toHaveBeenCalled();
  });

  it("retries anything else", async () => {
    const spies = handlers();

    renderCard(failedView({ provider: "slack", code: "rateLimited" }), spies);

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(spies.onRetry).toHaveBeenCalledOnce();
  });
});
