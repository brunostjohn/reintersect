import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StepPasteCode from "$lib/components/ui/settings/parts/agents/connect/StepPasteCode.svelte";

vi.mock("$lib/effect", () => ({
  eq: { mutationOptions: (options: unknown) => options },
  ModelRPCClient: {},
}));

const mocks = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return {
    ...actual,
    createMutation: () => ({ isPending: false, mutate: mocks.mutate }),
  };
});

const PASTE_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://claude.ai/oauth/authorize",
  callback: "ProviderPage",
} as const;

const DEAD_LOOPBACK_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://auth.openai.com/oauth/authorize",
  callback: "DeadLoopback",
} as const;

const VALID_GRANT = "ac_01JQZX9K2M4N6P8R#Yk9wZW5BSVN0YXRlVmFsdWU";

const LOOPBACK_URL =
  "http://localhost:1455/auth/callback?code=ac_01JQZX9K2M4N6P8R&state=Yk9wZW5BSVN0YXRlVmFsdWU";

const renderStep = (props: Record<string, unknown> = {}) =>
  render(StepPasteCode, {
    provider: "AnthropicClaudeCode",
    owner: "personal",
    flow: PASTE_FLOW,
    failure: null,
    onConnected: vi.fn(),
    onFailure: vi.fn(),
    onBack: vi.fn(),
    ...props,
  });

const connectButton = () => screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;

afterEach(() => {
  cleanup();
  mocks.mutate.mockReset();
});

describe("StepPasteCode", () => {
  it("labels the field instead of relying on a placeholder", () => {
    renderStep();

    expect(screen.getByLabelText("Authorization code")).toBeTruthy();
  });

  it("keeps Connect disabled until the paste parses", async () => {
    renderStep();

    expect(connectButton().disabled).toBe(true);

    await fireEvent.input(screen.getByLabelText("Authorization code"), {
      target: { value: VALID_GRANT },
    });

    expect(connectButton().disabled).toBe(false);
    expect(screen.getByText("Looks right")).toBeTruthy();
  });

  it("stays disabled for a code with no state, and says so after blur", async () => {
    renderStep();

    const input = screen.getByLabelText("Authorization code");

    await fireEvent.input(input, { target: { value: "just-a-code" } });
    expect(connectButton().disabled).toBe(true);

    expect(screen.queryByRole("alert")).toBeNull();

    await fireEvent.blur(input);
    expect(screen.getByRole("alert").textContent).toContain("complete code");
  });

  it("reports a provider denial in the paste rather than a generic parse complaint", async () => {
    renderStep();

    const input = screen.getByLabelText("Authorization code");

    await fireEvent.input(input, {
      target: { value: "http://localhost:1455/auth/callback?error=access_denied&state=abc" },
    });
    await fireEvent.blur(input);

    expect(screen.getByRole("alert").textContent).toContain("access_denied");
  });

  it("shows a server failure even when the paste looks well-formed", async () => {
    renderStep({ failure: { _tag: "GrantRejected" } });

    await fireEvent.input(screen.getByLabelText("Authorization code"), {
      target: { value: VALID_GRANT },
    });

    expect(screen.getByRole("alert").textContent).toContain("turned that code down");
  });

  it("wires the error to the field for assistive tech", () => {
    renderStep({ failure: { _tag: "InvalidGrant" } });

    const input = screen.getByLabelText("Authorization code");

    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("authorization-grant-problem");
    expect(document.getElementById("authorization-grant-problem")).toBeTruthy();
  });

  it("asks for the address when the callback is a page that never loads", () => {
    renderStep({ flow: DEAD_LOOPBACK_FLOW });

    expect(screen.getByLabelText("Page address")).toBeTruthy();
    expect(screen.getByText(/error page and all/)).toBeTruthy();
  });

  it("does not send them hunting for a code there is no page to show", () => {
    renderStep({ flow: DEAD_LOOPBACK_FLOW });

    expect(screen.queryByText(/including anything after/)).toBeNull();
    expect(screen.queryByLabelText("Authorization code")).toBeNull();
  });

  it("complains about an incomplete address, not an incomplete code", async () => {
    renderStep({ flow: DEAD_LOOPBACK_FLOW });

    const input = screen.getByLabelText("Page address");

    await fireEvent.input(input, { target: { value: "http://localhost:1455/auth/callback" } });
    await fireEvent.blur(input);

    expect(screen.getByRole("alert").textContent).toContain("full address");
  });

  it("still accepts the loopback URL and says it looks right", async () => {
    renderStep({ flow: DEAD_LOOPBACK_FLOW });

    await fireEvent.input(screen.getByLabelText("Page address"), {
      target: { value: LOOPBACK_URL },
    });

    expect(connectButton().disabled).toBe(false);
    expect(screen.getByText("Looks right")).toBeTruthy();
  });

  it("hands up whether the code added an account or refreshed one", async () => {
    mocks.mutate.mockImplementation((_grant, options) =>
      options?.onSuccess?.({ email: { _tag: "None" }, outcome: "Added" }),
    );
    const onConnected = vi.fn();

    renderStep({ onConnected });

    await fireEvent.input(screen.getByLabelText("Authorization code"), {
      target: { value: VALID_GRANT },
    });
    await fireEvent.click(connectButton());

    expect(mocks.mutate).toHaveBeenCalledWith(VALID_GRANT, expect.anything());
    expect(onConnected).toHaveBeenCalledExactlyOnceWith("Added");
  });
});
