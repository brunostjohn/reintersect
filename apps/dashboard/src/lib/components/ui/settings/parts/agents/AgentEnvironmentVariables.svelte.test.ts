import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentEnvironmentVariables from "./AgentEnvironmentVariables.svelte";

const query = {
  current: [
    {
      id: "variable-1",
      key: "DEPLOY_TOKEN",
      updatedAt: "2026-08-28T12:00:00.000Z",
    },
  ],
  loading: false,
  incompleteWithData: false,
  error: null,
  refetch: vi.fn(),
};

vi.mock("@reintersect/zero", () => ({
  queries: {
    agentEnvironmentVariables: {
      personal: vi.fn(),
      workspace: vi.fn(),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => query,
}));

vi.mock("$lib/effect", () => ({
  AgentEnvironmentVariablesRPCClient: {},
  eq: { mutationOptions: (options: unknown) => options },
}));

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));

beforeEach(() => {
  cleanup();
  query.current = [
    {
      id: "variable-1",
      key: "DEPLOY_TOKEN",
      updatedAt: "2026-08-28T12:00:00.000Z",
    },
  ];
  query.loading = false;
  query.incompleteWithData = false;
  query.error = null;
});

describe("AgentEnvironmentVariables", () => {
  it("shows only a fixed mask for stored values", () => {
    render(AgentEnvironmentVariables, { variableScope: "personal" });

    expect(screen.getByText("DEPLOY_TOKEN")).toBeTruthy();
    expect(screen.getByTestId("masked-environment-variable").textContent?.trim()).toBe(
      "••••••••••••",
    );
    expect(screen.queryByText(/secret/i)).toBeNull();
  });

  it("opens edits with the key preloaded and the replacement blank", async () => {
    render(AgentEnvironmentVariables, { variableScope: "personal" });

    await fireEvent.click(screen.getByRole("button", { name: "Edit DEPLOY_TOKEN" }));

    expect((screen.getByLabelText("Variable name") as HTMLInputElement).value).toBe("DEPLOY_TOKEN");
    expect((screen.getByLabelText("Replacement value") as HTMLTextAreaElement).value).toBe("");
    expect(
      screen.getByText("Leave blank to keep the current value. Saved values remain hidden."),
    ).toBeTruthy();
  });

  it("preserves a failed replacement and clears it after closing", async () => {
    render(AgentEnvironmentVariables, { variableScope: "personal" });

    await fireEvent.click(screen.getByRole("button", { name: "Edit DEPLOY_TOKEN" }));
    const replacement = screen.getByLabelText("Replacement value") as HTMLTextAreaElement;
    await fireEvent.input(replacement, { target: { value: "next-secret" } });
    await fireEvent.click(screen.getByRole("button", { name: "Save variable" }));

    expect(replacement.value).toBe("next-secret");

    await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await fireEvent.click(screen.getByRole("button", { name: "Edit DEPLOY_TOKEN" }));

    expect((screen.getByLabelText("Replacement value") as HTMLTextAreaElement).value).toBe("");
  });

  it("distinguishes loading from an empty current result", () => {
    query.current = [];
    query.loading = true;

    render(AgentEnvironmentVariables, { variableScope: "workspace" });

    expect(screen.getByLabelText("Loading environment variables")).toBeTruthy();
    expect(screen.queryByText("No environment variables yet")).toBeNull();
  });
});
