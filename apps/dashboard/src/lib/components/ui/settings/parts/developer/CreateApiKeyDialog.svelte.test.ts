import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CreateApiKeyDialog from "$lib/components/ui/settings/parts/developer/CreateApiKeyDialog.svelte";

const { createApiKey } = vi.hoisted(() => ({ createApiKey: vi.fn() }));

vi.mock("$lib/authClient", () => ({
  auth: { apiKey: { create: createApiKey } },
}));

const RAW_API_KEY = "rei_example-secret-shown-once";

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

afterEach(() => {
  cleanup();
  createApiKey.mockReset();
  setPhoneViewport(false);
});

describe("CreateApiKeyDialog", () => {
  it("opens the desktop form with safe defaults and disabled submission", async () => {
    setPhoneViewport(false);
    render(CreateApiKeyDialog);

    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));

    const dialog = await screen.findByRole("dialog", { name: "Create API key" });
    expect(dialog).toBeDefined();
    expect((screen.getByLabelText("Key name") as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("combobox", { name: "Expiry" }).textContent).toContain("90 days");
    expect(screen.getByRole("combobox", { name: "Access" }).textContent).toContain("Read only");
    expect((screen.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByText("Choose whether this key may create and edit replies.")).toBeDefined();
  });

  it("resets the form when cancel closes it", async () => {
    render(CreateApiKeyDialog);
    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));

    const nameInput = await screen.findByLabelText("Key name");
    await fireEvent.input(nameInput, { target: { value: "Deployments" } });
    expect((nameInput as HTMLInputElement).value).toBe("Deployments");

    await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Create API key" })).toBeNull(),
    );

    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));
    expect(((await screen.findByLabelText("Key name")) as HTMLInputElement).value).toBe("");
  });

  it("opens the mobile drawer form", async () => {
    setPhoneViewport(true);
    render(CreateApiKeyDialog);

    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));

    expect(await screen.findByRole("dialog", { name: "Create API key" })).toBeDefined();
    expect(document.querySelector("[data-vaul-drawer]")).not.toBeNull();
    expect((screen.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("creates a scoped key and reveals its secret exactly once", async () => {
    createApiKey.mockResolvedValue({ data: { key: RAW_API_KEY }, error: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(CreateApiKeyDialog);
    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));
    await fireEvent.input(await screen.findByLabelText("Key name"), {
      target: { value: "  Deployments  " },
    });

    await vi.waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    await fireEvent.click(screen.getByRole("button", { name: "Create key" }));

    await vi.waitFor(() =>
      expect(createApiKey).toHaveBeenCalledWith({
        expiresIn: 90 * 24 * 60 * 60,
        metadata: { access: "read" },
        name: "Deployments",
        prefix: "rei_",
      }),
    );
    expect((await screen.findByTestId("created-api-key")).textContent).toContain(RAW_API_KEY);

    await fireEvent.click(screen.getByRole("button", { name: "Copy API key" }));
    expect(writeText).toHaveBeenCalledWith(RAW_API_KEY);
    expect(screen.getByRole("button", { name: "Copied" })).toBeDefined();

    await fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Save your API key" })).toBeNull(),
    );
    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));
    expect(await screen.findByRole("dialog", { name: "Create API key" })).toBeDefined();
    expect(screen.queryByText(RAW_API_KEY)).toBeNull();
  });

  it("keeps the form open and reports creation failures", async () => {
    createApiKey.mockResolvedValue({ data: null, error: new Error("Workspace is unpaid") });

    render(CreateApiKeyDialog);
    await fireEvent.click(screen.getByRole("button", { name: "Create API key" }));
    await fireEvent.input(await screen.findByLabelText("Key name"), {
      target: { value: "Deployments" },
    });
    await vi.waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    await fireEvent.click(screen.getByRole("button", { name: "Create key" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Workspace is unpaid");
    expect(screen.getByRole("dialog", { name: "Create API key" })).toBeDefined();
    expect(screen.queryByTestId("created-api-key")).toBeNull();
  });
});
