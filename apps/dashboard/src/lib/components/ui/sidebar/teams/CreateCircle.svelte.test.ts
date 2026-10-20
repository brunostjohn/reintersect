import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateCircle from "./CreateCircle.svelte";

const flag = vi.hoisted(() => ({ value: true as boolean | undefined }));

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({
    get flagValue() {
      return flag.value;
    },
  }),
}));
vi.mock("$lib/components/connect/useDiscordConnectFlag.svelte", () => ({
  useDiscordConnectFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/components/ui/sidebar/teams/TeamsForm.svelte", async () => ({
  default: (await import("./TeamsFormStub.test.svelte")).default,
}));

const setPhoneViewport = (matches: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  }));
};

beforeEach(() => {
  flag.value = true;
});

afterEach(() => {
  cleanup();
  setPhoneViewport(false);
});

describe("CreateCircle type choice", () => {
  it.each([
    { flagValue: true, external: false, phone: false, kindChoice: "true" },
    { flagValue: true, external: false, phone: true, kindChoice: "true" },
    { flagValue: false, external: false, phone: false, kindChoice: "false" },
    { flagValue: undefined, external: false, phone: false, kindChoice: "false" },
    { flagValue: true, external: true, phone: false, kindChoice: "false" },
    { flagValue: true, external: true, phone: true, kindChoice: "false" },
  ])(
    "passes kindChoice=$kindChoice with flag $flagValue, external $external, phone $phone",
    async ({ flagValue, external, phone, kindChoice }) => {
      flag.value = flagValue;
      setPhoneViewport(phone);

      render(CreateCircle, { props: { open: true, external } });

      const form = await screen.findByTestId("teamsFormStub");

      expect(form.dataset.kindChoice).toBe(kindChoice);
      expect(form.dataset.external).toBe(String(external));
    },
  );
});

it("opens creation from the accessible header icon", async () => {
  render(CreateCircle, { props: { showMenuTrigger: true, headerTrigger: true } });

  const trigger = screen.getByRole("button", { name: m.sidebar_circles_create_title() });
  expect(trigger.textContent?.trim()).toBe("");
  expect(trigger.closest('[data-sidebar="menu-item"]')).toBeNull();
  await fireEvent.click(trigger);
  expect(await screen.findByTestId("teamsFormStub")).toBeTruthy();
});
