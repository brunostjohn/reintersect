import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MentionShareGateDialog from "./MentionShareGateDialog.svelte";
import { memberRecipient } from "./shareGate";

const fabia = memberRecipient("fabia", { name: "Fabia Becaus" });
const austin = memberRecipient("austin", { name: "Austin Powers" });

const props: ComponentProps<typeof MentionShareGateDialog> = {
  open: true,
  canShare: true,
  conversations: [
    {
      id: "chat-1",
      title: "Pricing rethink",
      canShare: true,
      missingMembers: [],
      missingCircles: [{ kind: "circle", id: "circle-1", name: "Product", emoji: "🎨" }],
    },
  ],
  failed: false,
  sharing: false,
  onCancel: vi.fn(),
  onShare: vi.fn(),
  onSkip: vi.fn(),
};

afterEach(cleanup);

describe("sharing explanations", () => {
  it("only shows recipients needing access", async () => {
    render(MentionShareGateDialog, props);

    expect(await screen.findByText("Product")).toBeTruthy();
    expect(screen.queryByText("Already shared with")).toBeNull();
    expect(screen.getByText("Circles needing access")).toBeTruthy();
    expect(screen.getByText("Product")).toBeTruthy();
    expect(screen.getByText("🎨")).toBeTruthy();
    expect(screen.getByText(/including anyone who joins later/)).toBeTruthy();
  });

  it("names a person needing access without warning about unrelated future circle members", async () => {
    render(MentionShareGateDialog, {
      ...props,
      conversations: [{ ...props.conversations[0], missingCircles: [], missingMembers: [fabia] }],
    });

    expect(await screen.findByText("Fabia Becaus")).toBeTruthy();
    expect(screen.getByText("People needing access")).toBeTruthy();
    expect(screen.queryByText(/including anyone who joins later/)).toBeNull();
  });

  it("starts focus on the explanation rather than opening a recipient group", async () => {
    render(MentionShareGateDialog, {
      ...props,
      conversations: [{ ...props.conversations[0], missingMembers: [fabia, austin] }],
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByText("Who can open this conversation?"));
    });
    expect(screen.queryByRole("dialog", { name: "People needing access" })).toBeNull();
  });

  it("shows every person in a group when tapped", async () => {
    render(MentionShareGateDialog, {
      ...props,
      conversations: [{ ...props.conversations[0], missingMembers: [fabia, austin] }],
    });

    const trigger = await screen.findByRole("button", {
      name: "People needing access: show all 2",
    });
    expect(screen.queryByText("Fabia Becaus")).toBeNull();
    await fireEvent.click(trigger);

    const list = within(await screen.findByRole("dialog", { name: "People needing access" }));
    expect(list.getByText("Fabia Becaus")).toBeTruthy();
    expect(list.getByText("Austin Powers")).toBeTruthy();
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    const scrollableList = list.getByRole("list");
    Object.defineProperty(scrollableList, "scrollHeight", { value: 600 });
    await fireEvent.keyDown(trigger, { key: "End" });
    expect(scrollableList.scrollTop).toBe(600);
    await fireEvent.keyDown(trigger, { key: "Home" });
    expect(scrollableList.scrollTop).toBe(0);
    await fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "People needing access" })).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "Share and post" })).toBeTruthy();
  });

  it("shows the full circle list on hover", async () => {
    render(MentionShareGateDialog, {
      ...props,
      conversations: [
        {
          ...props.conversations[0],
          missingCircles: [
            { kind: "circle", id: "product", name: "Product", emoji: "🎨" },
            { kind: "circle", id: "engineering", name: "Engineering", emoji: "🛠️" },
          ],
        },
      ],
    });

    await fireEvent.pointerEnter(
      await screen.findByRole("button", { name: "Circles needing access: show all 2" }),
      { pointerType: "mouse" },
    );

    const list = within(await screen.findByRole("dialog", { name: "Circles needing access" }));
    expect(list.getByText("Product")).toBeTruthy();
    expect(list.getByText("Engineering")).toBeTruthy();
  });
});
