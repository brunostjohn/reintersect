import type { ComponentProps } from "svelte";
import type { PersonWaitView } from "$lib/components/persons";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PANE_CARDS } from "$lib/components/circleChat/corrections/correctionStoryFixtures";
import { externalWaitAuthor } from "$lib/components/persons/personCardView";
import PaneHeaderFull from "./PaneHeaderFull.svelte";

const rename = vi.hoisted(() => vi.fn());
const waitChip = vi.hoisted(() => vi.fn());
const panePeople = vi.hoisted(() => vi.fn());

vi.mock("$lib/components/circleChat/corrections/corrections.svelte", () => ({
  useConversationCorrections: () => ({ rename }),
}));
vi.mock("./PanePeople.svelte", () => ({ default: panePeople }));
vi.mock("$lib/components/persons", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/persons")>()),
  ExternalWaitChip: waitChip,
}));
vi.mock("./PaneStatusHistory.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/stories/pane/PaneStoryLine.svelte", () => ({ default: () => undefined }));

const empty = createRawSnippet(() => ({ render: () => "<span></span>" }));
const props = (writable = true): ComponentProps<typeof PaneHeaderFull> => ({
  card: PANE_CARDS.doing,
  history: [],
  agreement: null,
  decision: null,
  decisionJump: null,
  post: undefined,
  teamSlug: "launch",
  placement: "side",
  renaming: false,
  actionsPending: false,
  writable,
  closeButton: empty,
  menu: empty,
  anchor: () => undefined,
  onrename: vi.fn(),
  onrenamed: vi.fn(),
  onjump: vi.fn(),
});

afterEach(() => {
  cleanup();
  rename.mockClear();
});

describe("conversation heading rename", () => {
  it.each(["machine", "person"] as const)(
    "opens the editor for a %s title",
    async (titleSource) => {
      const options = { ...props(), card: { ...PANE_CARDS.doing, titleSource } };
      const view = render(PaneHeaderFull, { props: options });

      await fireEvent.click(view.getByRole("button", { name: new RegExp(PANE_CARDS.doing.title) }));

      expect(options.onrename).toHaveBeenCalledOnce();
      await view.rerender({ renaming: true });
      const input = view.getByRole("textbox", { name: "Conversation title" });
      await waitFor(() => expect(document.activeElement).toBe(input));
      await fireEvent.input(input, { target: { value: "  Human title  " } });
      await fireEvent.keyDown(input, { key: "Enter" });
      await fireEvent.blur(input);

      expect(rename).toHaveBeenCalledExactlyOnceWith({
        postId: PANE_CARDS.doing.postId,
        title: "Human title",
      });
      expect(options.onrenamed).toHaveBeenCalledOnce();
    },
  );

  it("keeps read-only titles as headings without an edit control", () => {
    const view = render(PaneHeaderFull, { props: props(false) });

    expect(view.getByRole("heading", { level: 2 }).textContent).toContain(PANE_CARDS.doing.title);
    expect(view.queryByTitle("Rename")).toBeNull();
  });

  it("does not offer editing while the card is loading", () => {
    const view = render(PaneHeaderFull, { props: { ...props(), card: null } });

    expect(view.queryByTitle("Rename")).toBeNull();
    expect(view.queryByRole("textbox")).toBeNull();
  });

  it.each([
    { value: "Cancelled title", key: "Escape" },
    { value: "   ", key: "Enter" },
    { value: PANE_CARDS.doing.title, key: "Enter" },
  ])("does not rename for $key with '$value'", async ({ value, key }) => {
    const options = { ...props(), renaming: true };
    const view = render(PaneHeaderFull, { props: options });
    const input = view.getByRole("textbox", { name: "Conversation title" });
    await fireEvent.input(input, { target: { value } });
    await fireEvent.keyDown(input, { key });
    await fireEvent.blur(input);

    expect(rename).not.toHaveBeenCalled();
    expect(options.onrenamed).toHaveBeenCalledOnce();
  });
});

describe("outside waits", () => {
  const sam: PersonWaitView = {
    id: "wait-sam",
    personId: "person-sam",
    name: "Sam Lee",
    why: "Theo asked Sam to confirm the seat count",
    since: 0,
    conversationTitle: null,
    probable: false,
  };
  const dana: PersonWaitView = { ...sam, id: "wait-dana", personId: "person-dana", name: "Dana" };

  it("paints the lead wait, the waits row and the outside people with the card's first paint", () => {
    const card = {
      ...PANE_CARDS.doing,
      status: {
        ...PANE_CARDS.doing.status,
        phase: "waiting" as const,
        label: null,
        waitingOn: [externalWaitAuthor(sam), externalWaitAuthor(dana)],
      },
      externalWaits: [sam, dana],
    };

    render(PaneHeaderFull, { props: { ...props(), card } });

    expect(waitChip.mock.calls.map(([, chipProps]) => chipProps.wait.id)).toEqual([
      "wait-sam",
      "wait-dana",
    ]);
    expect(
      panePeople.mock.calls[0]?.[1].people.map(
        ({ author }: { author: { personId?: string } }) => author.personId,
      ),
    ).toEqual(expect.arrayContaining(["person-sam", "person-dana"]));
  });
});
