import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AgentAvatar from "./AgentAvatar.svelte";

afterEach(cleanup);

const faceOf = (container: HTMLElement) => container.querySelector("svg .mo-root");

describe("AgentAvatar", () => {
  it("keeps the face moving while animated, as the header does for a working agent", () => {
    const { container } = render(AgentAvatar, { conversationId: "conversation-1", animated: true });

    expect(faceOf(container)?.classList.contains("mo-always")).toBe(true);
  });

  it("only moves on hover by default", () => {
    const { container } = render(AgentAvatar, { conversationId: "conversation-1" });

    expect(faceOf(container)).not.toBeNull();
    expect(faceOf(container)?.classList.contains("mo-always")).toBe(false);
  });
});
