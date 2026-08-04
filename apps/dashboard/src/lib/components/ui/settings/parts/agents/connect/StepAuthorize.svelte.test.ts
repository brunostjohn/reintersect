import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StepAuthorize from "$lib/components/ui/settings/parts/agents/connect/StepAuthorize.svelte";

const PROVIDER_PAGE_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://claude.ai/oauth/authorize",
  callback: "ProviderPage",
} as const;

const DEAD_LOOPBACK_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://auth.openai.com/oauth/authorize",
  callback: "DeadLoopback",
} as const;

const renderStep = (props: Record<string, unknown> = {}) =>
  render(StepAuthorize, {
    provider: "AnthropicClaudeCode",
    flow: PROVIDER_PAGE_FLOW,
    onOpened: vi.fn(),
    ...props,
  });

beforeEach(() => vi.stubGlobal("open", vi.fn()));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StepAuthorize", () => {
  it("promises a code only where a page exists to show one", () => {
    renderStep();

    expect(screen.getByText(/show you a code to paste back here/)).toBeTruthy();
  });

  it("warns that the callback will look like a failure before sending them to it", () => {
    renderStep({ provider: "OpenAICodex", flow: DEAD_LOOPBACK_FLOW });

    expect(screen.getByText(/a page that won't load/)).toBeTruthy();
    expect(screen.getByText(/its address is what you'll paste back here/)).toBeTruthy();
  });

  it("does not promise a code when there is no page to show one", () => {
    renderStep({ provider: "OpenAICodex", flow: DEAD_LOOPBACK_FLOW });

    expect(screen.queryByText(/show you a code/)).toBeNull();
  });

  it("says it before the user commits, not after", () => {
    renderStep({ provider: "OpenAICodex", flow: DEAD_LOOPBACK_FLOW });

    expect(screen.getByText(/a page that won't load/)).toBeTruthy();
    expect(window.open).not.toHaveBeenCalled();
  });

  it("opens the authorize page in a new tab and advances", async () => {
    const onOpened = vi.fn();
    renderStep({ onOpened });

    await fireEvent.click(screen.getByRole("button", { name: /Continue/ }));

    expect(window.open).toHaveBeenCalledWith(
      PROVIDER_PAGE_FLOW.authoriseUrl,
      "_blank",
      "noopener,noreferrer",
    );
    expect(onOpened).toHaveBeenCalledOnce();
  });
});
