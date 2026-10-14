import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConversationPage from "./+page.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  chatView: vi.fn(),
  surface: { state: "chat" as "chat" | "legacy" | "pending", teamId: "team-product" },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("./LegacyConversationPage.svelte", async () => ({
  default: (await import("$lib/components/circleChat/shell/PassthroughProbe.test.svelte")).default,
}));
vi.mock("$lib/components/circleChat/shell", () => ({
  CircleChatViewSlot: mocks.chatView,
  useCircleChatSurface: () => mocks.surface,
}));

const renderPage = async () => {
  render(ConversationPage, {
    props: {
      data: { slug: "product", teamSlug: "product", postId: "post-launch" },
      params: { slug: "product", id: "post-launch" },
    },
  });
  await tick();
};

const legacyPage = () => screen.queryByTestId("passthrough");

beforeEach(() => {
  mocks.surface.state = "chat";
});

afterEach(() => {
  cleanup();
});

describe("canonical conversation page", () => {
  it("shows the circle chat and counts the pane link once chat is on", async () => {
    await renderPage();

    expect(mocks.chatView).toHaveBeenCalledOnce();
    expect(legacyPage()).toBeNull();
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("circle_chat_conversation_opened", {
      target_circle_id: "team-product",
      from: "pane_link",
    });
  });

  it("shows the legacy conversation page while chat is off", async () => {
    mocks.surface.state = "legacy";

    await renderPage();

    expect(legacyPage()).not.toBeNull();
    expect(mocks.chatView).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("mounts neither the chat nor the legacy page while the surface is pending", async () => {
    mocks.surface.state = "pending";

    await renderPage();

    expect(mocks.chatView).not.toHaveBeenCalled();
    expect(legacyPage()).toBeNull();
  });
});
