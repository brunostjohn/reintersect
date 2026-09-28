import type { SubmitFunction } from "@sveltejs/kit";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAIM_DOMAIN_LABEL } from "$lib/components/onboarding/domainStepCopy";
import OnboardingFlowPlayground from "$lib/components/onboarding/story/OnboardingFlowPlayground.svelte";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(() => Promise.resolve()),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));
vi.mock("$app/paths", () => ({ base: "", resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/onboarding/you"), state: {} },
}));
vi.mock("$app/forms", () => ({
  applyAction: async () => undefined,
  deserialize: () => undefined,
  enhance: (form: HTMLFormElement, submit: SubmitFunction) => {
    const handle = async (event: SubmitEvent) => {
      event.preventDefault();

      const controller = new AbortController();
      await submit({
        action: new URL(form.action),
        cancel: () => controller.abort(),
        controller,
        formData: new FormData(form),
        formElement: form,
        submitter: event.submitter,
      });
    };

    form.addEventListener("submit", handle);

    return { destroy: () => form.removeEventListener("submit", handle) };
  },
}));
vi.mock("$lib/authClient", async () => {
  const { createAuthClient } = await import("better-auth/svelte");

  return {
    auth: createAuthClient({
      baseURL: "https://storybook.invalid/auth",
      fetchOptions: { customFetchImpl: (input, init) => globalThis.fetch(input, init) },
    }),
  };
});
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

const STEP_TIMEOUT = { timeout: 8000 };

const primaryButton = () => document.querySelector<HTMLButtonElement>("button.bg-brand-600");

const clickPrimary = async (name: string) => {
  await waitFor(() => {
    expect(primaryButton()?.textContent?.trim()).toBe(name);
    expect(primaryButton()?.disabled).toBe(false);
  }, STEP_TIMEOUT);

  const button = primaryButton();
  if (button) await fireEvent.click(button);
};

const heading = (name: string) => screen.findByRole("heading", { name }, STEP_TIMEOUT);

afterEach(() => cleanup());

describe("onboarding playthrough", () => {
  it("takes a founder from You to the finished workspace", async () => {
    render(OnboardingFlowPlayground, { props: { scenario: "founder", speed: "instant" } });

    await fireEvent.input(await screen.findByLabelText(m.onboarding_you_first_name_label()), {
      target: { value: "Maya" },
    });
    await fireEvent.input(screen.getByLabelText(m.onboarding_you_last_name_label()), {
      target: { value: "Chen" },
    });
    await clickPrimary(m.common_actions_continue());

    await heading(m.onboarding_workspace_title());
    await fireEvent.input(screen.getByLabelText(m.onboarding_workspace_name_label()), {
      target: { value: "Acme" },
    });
    await clickPrimary(m.common_actions_continue());

    await heading(m.onboarding_domain_title());
    await clickPrimary(CLAIM_DOMAIN_LABEL);

    await heading(m.slack_import_connect_title());
    await fireEvent.click(
      await screen.findByRole("button", { name: m.onboarding_step_skip() }, STEP_TIMEOUT),
    );

    await waitFor(
      () =>
        expect(screen.queryByRole("heading", { name: m.slack_import_connect_title() })).toBeNull(),
      STEP_TIMEOUT,
    );
    await fireEvent.click(
      await screen.findByRole("button", { name: m.onboarding_step_skip() }, STEP_TIMEOUT),
    );
    await heading(m.onboarding_tools_title());
    await clickPrimary(m.common_actions_continue());

    await heading(m.onboarding_plan_title());
    await clickPrimary(m.common_actions_continue());

    expect(await heading("You're in")).not.toBeNull();
  }, 40_000);

  it("offers a domain match to a joiner and lands them in the joiner steps", async () => {
    render(OnboardingFlowPlayground, { props: { scenario: "joiner", speed: "instant" } });

    await fireEvent.input(await screen.findByLabelText(m.onboarding_you_first_name_label()), {
      target: { value: "Sam" },
    });
    await fireEvent.input(screen.getByLabelText(m.onboarding_you_last_name_label()), {
      target: { value: "Rivera" },
    });
    await clickPrimary(m.common_actions_continue());

    await fireEvent.click(
      await screen.findByRole(
        "button",
        { name: m.onboarding_join_offer_join({ workspaceName: "Acme" }) },
        STEP_TIMEOUT,
      ),
    );

    await heading(m.onboarding_plan_title());
    await clickPrimary(m.common_actions_continue());
    await heading(m.onboarding_tools_title());
    await clickPrimary(m.common_actions_continue());

    expect(await heading("You're in")).not.toBeNull();
  }, 40_000);
});
