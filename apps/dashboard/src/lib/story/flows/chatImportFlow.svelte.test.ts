import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROPOSAL_FAILED_LINE } from "$lib/components/chatImport/circles/circlesCopy";
import {
  CONNECT_CTA,
  CONNECT_EXPORT_LINK,
  CONNECT_FAILURE_LINES,
  CONNECT_RETRY_CTA,
} from "$lib/components/chatImport/connect/connectCopy";
import { HOME_CARD_TITLES } from "$lib/components/chatImport/home/homeCopy";
import ChatImportFlowPlayground from "$lib/components/chatImport/story/ChatImportFlowPlayground.svelte";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/onboarding/slack?from=settings"), state: {} },
}));
vi.mock("$lib/components/Head.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/UpdatePlease.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
    capture: () => undefined,
  },
}));

class StoryResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", StoryResizeObserver);
Element.prototype.scrollTo = () => undefined;

const STEP_TIMEOUT = { timeout: 8000 };

const wizardPosition = () =>
  screen
    .queryByRole("progressbar", { name: m.chat_import_wizard_progress_label() })
    ?.getAttribute("aria-valuenow");

const primaryButton = () => document.querySelector<HTMLButtonElement>("button.bg-brand-600");

const advanceFrom = async (position: string) => {
  await waitFor(() => {
    expect(wizardPosition()).toBe(position);
    expect(primaryButton()?.disabled).toBe(false);
  }, STEP_TIMEOUT);

  const button = primaryButton();
  if (button) await fireEvent.click(button);
};

const onPartners = () => screen.queryByText(m.chat_import_partners_title()) !== null;

const throughPartners = async () => {
  await waitFor(() => expect(onPartners() || wizardPosition() === "3").toBe(true), STEP_TIMEOUT);

  if (onPartners()) await advanceFrom("2");
};

afterEach(() => cleanup());

describe("Slack import playthrough", () => {
  it("walks from Connect to a finished import over the fake backend", async () => {
    render(ChatImportFlowPlayground, { props: { scenario: "connect", speed: "instant" } });

    await fireEvent.click(await screen.findByRole("button", { name: CONNECT_CTA }));
    await fireEvent.click(await screen.findByRole("button", { name: "Allow" }, STEP_TIMEOUT));

    await advanceFrom("2");
    await throughPartners();
    await advanceFrom("3");
    await advanceFrom("4");
    await advanceFrom("5");

    await waitFor(() => expect(wizardPosition()).toBe("6"), STEP_TIMEOUT);
    await fireEvent.click(screen.getByRole("button", { name: "Drop in a sample export" }));
    await advanceFrom("6");

    expect(await screen.findByText(HOME_CARD_TITLES.done, {}, { timeout: 15_000 })).not.toBeNull();
  }, 30_000);

  it("reviews the confirmed circles from the shell's Back and continues to People", async () => {
    render(ChatImportFlowPlayground, { props: { scenario: "connect", speed: "instant" } });

    await fireEvent.click(await screen.findByRole("button", { name: CONNECT_CTA }));
    await fireEvent.click(await screen.findByRole("button", { name: "Allow" }, STEP_TIMEOUT));
    await advanceFrom("2");
    await throughPartners();
    await waitFor(() => expect(wizardPosition()).toBe("3"), STEP_TIMEOUT);

    const [shellBack] = screen.getAllByRole("button", { name: m.common_actions_back() });
    if (shellBack) await fireEvent.click(shellBack);

    const continueButton = await screen.findByRole(
      "button",
      { name: m.common_actions_continue() },
      STEP_TIMEOUT,
    );
    expect(wizardPosition()).toBe("2");
    expect(screen.queryByRole("button", { name: /^Create/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();

    await fireEvent.click(continueButton);
    await waitFor(() => expect(wizardPosition()).toBe("3"), STEP_TIMEOUT);
  }, 30_000);

  it("builds the workspace from an uploaded export instead of a connection", async () => {
    render(ChatImportFlowPlayground, { props: { scenario: "export", speed: "instant" } });

    await fireEvent.click(await screen.findByRole("button", { name: CONNECT_EXPORT_LINK }));
    await waitFor(
      () =>
        expect(
          screen.getByRole<HTMLButtonElement>("button", { name: "Drop in a sample export" })
            .disabled,
        ).toBe(false),
      STEP_TIMEOUT,
    );
    await fireEvent.click(screen.getByRole("button", { name: "Drop in a sample export" }));

    await advanceFrom("2");
    await throughPartners();
    await advanceFrom("3");
    await advanceFrom("4");
    await advanceFrom("5");
    await advanceFrom("6");

    expect(await screen.findByText(HOME_CARD_TITLES.done, {}, { timeout: 15_000 })).not.toBeNull();
  }, 30_000);

  it("shows the denied consent and the failed proposal before recovering", async () => {
    render(ChatImportFlowPlayground, { props: { scenario: "chaos", speed: "instant" } });

    await fireEvent.click(await screen.findByRole("button", { name: CONNECT_CTA }));
    await fireEvent.click(await screen.findByRole("button", { name: "Cancel" }, STEP_TIMEOUT));
    expect(await screen.findByText(CONNECT_FAILURE_LINES.denied)).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: CONNECT_RETRY_CTA }));
    await fireEvent.click(await screen.findByRole("button", { name: "Allow" }, STEP_TIMEOUT));
    expect(await screen.findByText(PROPOSAL_FAILED_LINE, {}, STEP_TIMEOUT)).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));
    await waitFor(() => expect(screen.queryByText(PROPOSAL_FAILED_LINE)).toBeNull(), STEP_TIMEOUT);
    expect(await screen.findByText(PROPOSAL_FAILED_LINE, {}, STEP_TIMEOUT)).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));
    await waitFor(() => expect(screen.queryByText(PROPOSAL_FAILED_LINE)).toBeNull(), STEP_TIMEOUT);

    await advanceFrom("2");
    await waitFor(() => {
      expect(onPartners()).toBe(true);
      expect(screen.getByRole("button", { name: m.common_actions_try_again() })).not.toBeNull();
    }, STEP_TIMEOUT);
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));
    await waitFor(
      () => expect(screen.queryByRole("button", { name: m.common_actions_try_again() })).toBeNull(),
      STEP_TIMEOUT,
    );
    await throughPartners();
    await waitFor(() => expect(wizardPosition()).toBe("3"), STEP_TIMEOUT);
  }, 30_000);
});
