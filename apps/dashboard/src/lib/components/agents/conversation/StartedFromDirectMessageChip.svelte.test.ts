import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import StartedFromDirectMessageChip from "./StartedFromDirectMessageChip.svelte";

const VIEWER = "member-me";

const PARTNER = "member-fabia";

const zero = vi.hoisted(() => ({
  row: undefined as unknown,
  queried: [] as unknown[],
}));

vi.mock("$app/paths", () => ({ base: "" }));
vi.mock("@reintersect/zero", () => ({
  queries: {
    people: { messageWithPeople: (args: unknown) => ({ name: "messageWithPeople", args }) },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => ({
    get current() {
      zero.queried.push(query());

      return zero.row;
    },
  }),
}));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const member = (id: string, firstName: string | null) => ({
  id,
  user: { id: `u-${id}`, firstName },
});

interface MessageOptions {
  readonly from: string;
  readonly to: string;
  readonly partnerName?: string | null;
}

const message = ({ from, to, partnerName = "Fabia" }: MessageOptions) => ({
  id: "message-1",
  fromMemberId: from,
  toMemberId: to,
  fromMember: member(from, from === VIEWER ? "Bruno" : partnerName),
  toMember: member(to, to === VIEWER ? "Bruno" : partnerName),
});

const renderChip = () =>
  render(StartedFromDirectMessageChip, {
    props: { messageId: "message-1" },
    context: AUTH_CONTEXT,
  });

afterEach(() => {
  cleanup();
  zero.row = undefined;
  zero.queried = [];
});

describe("StartedFromDirectMessageChip", () => {
  it("links the person who asked back to the message, naming the other person", () => {
    zero.row = message({ from: VIEWER, to: PARTNER });
    renderChip();

    const chip = screen.getByTestId("startedFromChip");

    expect(chip.tagName).toBe("A");
    expect(chip.getAttribute("href")).toBe(`/people/${PARTNER}#message-message-1`);
    expect(chip.textContent?.trim()).toBe(m.agents_conversation_started_from_dm({ name: "Fabia" }));
    expect(zero.queried).toContainEqual({ name: "messageWithPeople", args: { id: "message-1" } });
  });

  it("links the other person to the same message on their side of the conversation", () => {
    zero.row = message({ from: PARTNER, to: VIEWER });
    renderChip();

    const chip = screen.getByTestId("startedFromChip");

    expect(chip.getAttribute("href")).toBe(`/people/${PARTNER}#message-message-1`);
    expect(chip.textContent?.trim()).toBe(m.agents_conversation_started_from_dm({ name: "Fabia" }));
  });

  it("names nobody for a note to self or a person with no name yet", () => {
    zero.row = message({ from: VIEWER, to: VIEWER });
    const first = renderChip();

    expect(screen.getByTestId("startedFromChip").textContent?.trim()).toBe(
      m.agents_conversation_started_from_dm_unnamed(),
    );
    expect(screen.getByTestId("startedFromChip").getAttribute("href")).toBe(
      `/people/${VIEWER}#message-message-1`,
    );

    first.unmount();
    zero.row = message({ from: VIEWER, to: PARTNER, partnerName: null });
    renderChip();

    expect(screen.getByTestId("startedFromChip").textContent?.trim()).toBe(
      m.agents_conversation_started_from_dm_unnamed(),
    );
  });

  it("is plain text with no link and no name when the viewer cannot read the message", () => {
    renderChip();

    const chip = screen.getByTestId("startedFromChip");

    expect(chip.tagName).toBe("SPAN");
    expect(chip.textContent?.trim()).toBe(m.agents_conversation_started_from_dm_unnamed());
    expect(screen.queryByRole("link")).toBeNull();
  });
});
