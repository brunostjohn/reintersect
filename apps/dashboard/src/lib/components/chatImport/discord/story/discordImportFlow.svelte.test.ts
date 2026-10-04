import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DiscordImportFlowPlayground from "./DiscordImportFlowPlayground.svelte";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/onboarding/discord?from=settings"), state: {} },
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
    .queryByRole("progressbar", { name: m.chat_import_discord_connect_progress_label() })
    ?.getAttribute("aria-valuenow");

const addBot = async () =>
  fireEvent.click(
    await screen.findByRole("button", { name: m.chat_import_discord_connect_cta() }, STEP_TIMEOUT),
  );

const authorize = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Authorize" }, STEP_TIMEOUT));

const dropSampleExport = async () => {
  const drop = () => screen.getByRole<HTMLButtonElement>("button", { name: /sample export zip/ });

  await waitFor(() => expect(drop().disabled).toBe(false), STEP_TIMEOUT);
  await fireEvent.click(drop());
};

afterEach(() => cleanup());

describe("Discord import playthrough", () => {
  it("adds the bot, reads the server and reaches circles", async () => {
    render(DiscordImportFlowPlayground, { props: { scenario: "bot", speed: "instant" } });

    expect(await screen.findByText(m.chat_import_discord_connect_scope_heading())).not.toBeNull();

    await addBot();
    await authorize();

    await waitFor(() => expect(wizardPosition()).toBe("2"), STEP_TIMEOUT);
  }, 30_000);

  it("explains a missing Administrator grant and lets the admin add the bot again", async () => {
    render(DiscordImportFlowPlayground, { props: { scenario: "bot", speed: "instant" } });

    await addBot();
    await fireEvent.click(
      await screen.findByRole("checkbox", { name: "Administrator" }, STEP_TIMEOUT),
    );
    await authorize();

    expect(
      await screen.findByText(
        m.chat_import_discord_connect_failure_missing_permissions(),
        {},
        STEP_TIMEOUT,
      ),
    ).not.toBeNull();

    await addBot();
    await authorize();
    await waitFor(() => expect(wizardPosition()).toBe("2"), STEP_TIMEOUT);
  }, 30_000);

  it("shows the denied install without changing anything", async () => {
    render(DiscordImportFlowPlayground, { props: { scenario: "bot", speed: "instant" } });

    await addBot();
    await fireEvent.click(await screen.findByRole("button", { name: "Cancel" }, STEP_TIMEOUT));

    expect(
      await screen.findByText(m.chat_import_discord_connect_failure_denied(), {}, STEP_TIMEOUT),
    ).not.toBeNull();
    expect(screen.getByRole("button", { name: m.common_actions_try_again() })).not.toBeNull();
  }, 30_000);

  it("builds the import from a DiscordChatExporter upload", async () => {
    render(DiscordImportFlowPlayground, { props: { scenario: "archive", speed: "instant" } });

    await fireEvent.click(
      await screen.findByRole("button", { name: m.chat_import_discord_connect_export_link() }),
    );

    expect(
      await screen.findByText(m.chat_import_discord_connect_export_intro(), {}, STEP_TIMEOUT),
    ).not.toBeNull();

    await dropSampleExport();
    await waitFor(() => expect(wizardPosition()).toBe("2"), STEP_TIMEOUT);
  }, 30_000);

  it("asks for a fresh export when the first one rendered markdown", async () => {
    render(DiscordImportFlowPlayground, { props: { scenario: "chaos", speed: "instant" } });

    await fireEvent.click(
      await screen.findByRole("button", { name: m.chat_import_discord_connect_export_link() }),
    );
    await dropSampleExport();

    const [notice] = await screen.findAllByText(
      (_, element) =>
        element?.tagName === "P" &&
        element.textContent?.trim() ===
          m.chat_import_discord_connect_export_failure_markdown_rendered(),
      {},
      STEP_TIMEOUT,
    );
    expect(notice).not.toBeUndefined();

    await fireEvent.click(
      screen.getByRole("button", { name: m.chat_import_failed_upload_export_cta() }),
    );
    await waitFor(
      () =>
        expect(
          screen.queryByRole("button", { name: m.chat_import_failed_upload_export_cta() }),
        ).toBeNull(),
      STEP_TIMEOUT,
    );

    await fireEvent.click(screen.getByRole("button", { name: /json/ }));
    await waitFor(() => expect(wizardPosition()).toBe("2"), STEP_TIMEOUT);
  }, 30_000);
});
