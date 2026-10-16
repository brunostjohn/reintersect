import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import McpInputCard from "./McpInputCard.svelte";
import { storyInputRequest } from "./storyFixtures";

const NOW = 1_000_000;

const request = storyInputRequest({ expiresAt: NOW + 5 * 60_000 });

beforeEach(cleanup);

describe("McpInputCard", () => {
  it("says the connector is asking, not Reintersect, and quotes its message", () => {
    render(McpInputCard, {
      props: { request, status: "pending", viewer: "requester", nowMs: NOW },
    });

    expect(screen.getByText("Linear is asking for:")).toBeTruthy();
    expect(
      screen.getByText(
        "This request comes from Linear, not from Reintersect. Never enter passwords, codes or keys here.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Message from Linear").textContent).toContain(
      "Which project should the issue go in",
    );
    expect(screen.getByText("Expires in 5 minutes")).toBeTruthy();
  });

  it("points at each required field still empty and sends nothing", async () => {
    const onSend = vi.fn();

    render(McpInputCard, {
      props: { request, status: "pending", viewer: "requester", nowMs: NOW, onSend },
    });

    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getAllByText("Fill this in")).toHaveLength(2);

    await fireEvent.input(screen.getByLabelText("Issue title"), {
      target: { value: "Fix login" },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getAllByText("Fill this in")).toHaveLength(1);
  });

  it("lets anyone else see the request but not answer it", () => {
    render(McpInputCard, {
      props: { request, status: "pending", viewer: "observer", nowMs: NOW },
    });

    expect(screen.getByText("Only the person who started this can answer.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByLabelText("Issue title")).toBeNull();
  });

  it("offers only Skip when the connector asks for a secret", async () => {
    const onSkip = vi.fn();

    render(McpInputCard, {
      props: {
        request: storyInputRequest({
          requests: [
            {
              key: "login",
              method: "elicitation/create",
              mode: "form",
              requestedSchema: { type: "object", properties: { apiToken: { type: "string" } } },
            },
          ],
        }),
        status: "pending",
        viewer: "requester",
        nowMs: NOW,
        onSkip,
      },
    });

    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Skip" }));

    expect(onSkip).toHaveBeenCalledOnce();
  });

  it("shows how the request ended", () => {
    render(McpInputCard, {
      props: { request, status: "sent", viewer: "requester", nowMs: NOW },
    });

    expect(screen.getAllByText("Sent to Linear")).toHaveLength(2);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
