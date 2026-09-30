import type { SearchSettled } from "@reintersect/backend/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BeforePostStrip from "./BeforePostStrip.svelte";

const capture = vi.hoisted(() => vi.fn());
const ondismiss = vi.hoisted(() => vi.fn());
const rows = vi.hoisted(() => ({
  decisions: [
    {
      id: "decision-1",
      postId: "post-9",
      createdAt: new Date(2026, 2, 14).getTime(),
      resolvedBy: { id: "member-3", user: { firstName: "Priya", lastName: "Raman" } },
    },
    {
      id: "decision-2",
      postId: "post-12",
      createdAt: new Date(2026, 1, 2).getTime(),
      resolvedBy: { id: "member-4", user: { firstName: "Sam", lastName: "Okoro" } },
    },
    {
      id: "decision-3",
      postId: "post-18",
      createdAt: new Date(2026, 0, 8).getTime(),
      resolvedBy: { id: "member-5", user: { firstName: "Ines", lastName: "Duarte" } },
    },
  ],
  members: [
    { id: "member-1", user: { firstName: "Nadia", lastName: "Ali", image: null } },
    { id: "member-2", user: { firstName: "Tomas", lastName: "Brandt", image: null } },
  ],
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/prefetches/usePostPrefetch.svelte", () => ({ usePostPrefetch: () => undefined }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => Record<string, string> | undefined) => ({
    get current() {
      const args = query();
      if (args === undefined) return undefined;

      if (args.postId !== undefined) {
        const decision = rows.decisions.find((row) => row.postId === args.postId);

        return decision ? { id: args.postId, currentDecision: decision } : undefined;
      }

      return rows.members.find((member) => member.id === args.memberId);
    },
  }),
}));
vi.mock("@reintersect/zero", () => ({
  queries: {
    posts: { thisPost: (args: { postId: string }) => args },
    people: { person: (args: { memberId: string }) => args },
    decisions: {
      summaryForPost: (args: { postId: string }) => args,
      byId: (args: { decisionId: string; postId: string }) => args,
      nextForPost: (args: { postId: string; createdAfter: number }) => args,
    },
  },
}));

const CIRCLE_ID = "team-1";
const QUERY = "Where should billing live now that invoicing moved";
const LATER_QUERY = "Where should billing live now that invoicing and dunning moved";

const DECISIONS = [
  {
    kind: "decision",
    decisionId: "decision-1",
    postId: "post-9",
    teamSlug: "platform",
    title: "Billing moves to the platform circle in March",
    permalink: "/circles/platform/conversation/post-9",
  },
  {
    kind: "decision",
    decisionId: "decision-2",
    postId: "post-12",
    teamSlug: "platform",
    title: "Dunning emails keep sending from the notification service",
    permalink: "/circles/platform/conversation/post-12",
  },
  {
    kind: "decision",
    decisionId: "decision-3",
    postId: "post-18",
    teamSlug: "growth",
    title: "Plan changes wait for a pricing page copy review",
    permalink: "/circles/growth/conversation/post-18",
  },
] as const;

const CALL_DECISION = {
  kind: "call",
  memoryId: "memory-call-1",
  callId: "call-1",
  title: "Ship the onboarding checklist behind a flag",
  permalink: "/circles/platform/conversation/post-7/call/call-1/summary?source=citation&segment=18",
  decidedOn: new Date(2026, 2, 17).getTime(),
  sourceLabel: "Call · Partner sync · 12:34",
  quote: "We decided to ship the checklist behind a flag.",
} as const;

const PEOPLE = [
  {
    memberId: "member-1",
    name: "Nadia Ali",
    fact: "Owns billing, invoicing, and the dunning emails",
    memoryId: "memory-1",
  },
  {
    memberId: "member-2",
    name: "Tomas Brandt",
    fact: "Keeps the pricing page in step with billing",
    memoryId: "memory-2",
  },
];

const SETTLED: SearchSettled = { decisions: [DECISIONS[0]], owners: PEOPLE };
const DECISIONS_ONLY: SearchSettled = { decisions: DECISIONS, owners: [] };
const PEOPLE_ONLY: SearchSettled = { decisions: [], owners: PEOPLE };

const props = (overrides: Partial<Record<string, unknown>> = {}) => ({
  targetCircleId: CIRCLE_ID,
  settled: SETTLED,
  state: "populated" as const,
  query: QUERY,
  ondismiss,
  ...overrides,
});

const decisionLink = (title: string) => screen.getByRole("link", { name: new RegExp(title) });

beforeEach(() => {
  capture.mockClear();
  ondismiss.mockClear();
});

afterEach(cleanup);

describe("BeforePostStrip", () => {
  it("renders nothing while the draft is still being read", () => {
    const { container } = render(BeforePostStrip, props({ settled: null, state: "hidden" }));

    expect(container.querySelector("section")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders nothing when the draft matches nothing settled", () => {
    const { container } = render(
      BeforePostStrip,
      props({ settled: { decisions: [], owners: [] } }),
    );

    expect(container.querySelector("section")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("opens each settled decision from its own row", () => {
    render(BeforePostStrip, props({ settled: DECISIONS_ONLY }));

    expect(decisionLink(DECISIONS[0].title).getAttribute("href")).toBe(DECISIONS[0].permalink);
    expect(decisionLink(DECISIONS[2].title).getAttribute("href")).toBe(DECISIONS[2].permalink);
    expect(screen.getByText("Priya Raman")).toBeTruthy();
    expect(screen.getByText(/Mar 14/)).toBeTruthy();
  });

  it("opens a decision made on a call at the cited turn", async () => {
    render(
      BeforePostStrip,
      props({ settled: { decisions: [CALL_DECISION, DECISIONS[0]], owners: [] } }),
    );
    capture.mockClear();

    const link = decisionLink(CALL_DECISION.title);

    expect(link.getAttribute("href")).toBe(CALL_DECISION.permalink);
    expect(screen.getByText(/Mar 17/)).toBeTruthy();
    expect(decisionLink(DECISIONS[0].title).getAttribute("href")).toBe(DECISIONS[0].permalink);

    await fireEvent.click(link);

    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_clicked", {
      target_circle_id: CIRCLE_ID,
      kind: "decision",
    });
  });

  it("leaves out the section that has nothing to say", () => {
    const { unmount } = render(BeforePostStrip, props({ settled: DECISIONS_ONLY }));

    expect(screen.getByRole("heading", { name: "Already settled" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Might know more" })).toBeNull();

    unmount();
    render(BeforePostStrip, props({ settled: PEOPLE_ONLY }));

    expect(screen.queryByRole("heading", { name: "Already settled" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Might know more" })).toBeTruthy();
  });

  it("captures the decision a member opens", async () => {
    render(BeforePostStrip, props({ settled: DECISIONS_ONLY }));
    capture.mockClear();

    await fireEvent.click(decisionLink(DECISIONS[1].title));

    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_clicked", {
      target_circle_id: CIRCLE_ID,
      kind: "decision",
    });
  });

  it("shows the people behind the topic", () => {
    render(BeforePostStrip, props());

    expect(screen.getByRole("heading", { name: "Might know more" })).toBeTruthy();
    expect(screen.getByText("Nadia Ali")).toBeTruthy();
    expect(screen.getByText("Owns billing, invoicing, and the dunning emails")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Tomas Brandt/ }).getAttribute("href")).toBe(
      "/people/member-2",
    );
  });

  it("captures one shown event for the same draft", async () => {
    const { rerender } = render(BeforePostStrip, props());

    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_shown", {
      target_circle_id: CIRCLE_ID,
      decision_count: 1,
      owner_count: 2,
    });

    await rerender(props({ settled: null, state: "hidden" }));
    await rerender(props());

    expect(capture).toHaveBeenCalledOnce();

    await rerender(props({ query: LATER_QUERY }));

    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("captures the owner a member opens", async () => {
    render(BeforePostStrip, props());
    capture.mockClear();

    await fireEvent.click(screen.getByRole("link", { name: /Nadia Ali/ }));

    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_clicked", {
      target_circle_id: CIRCLE_ID,
      kind: "owner",
    });
  });

  it("dismisses one section without taking the other", async () => {
    render(BeforePostStrip, props());
    capture.mockClear();

    await fireEvent.click(screen.getByRole("button", { name: "Dismiss settled decisions" }));

    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_dismissed", {
      target_circle_id: CIRCLE_ID,
      section: "decisions",
      decision_count: 1,
      owner_count: 2,
    });
    expect(screen.queryByRole("heading", { name: "Already settled" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Might know more" })).toBeTruthy();
    expect(ondismiss).not.toHaveBeenCalled();
  });

  it("hands the dismissal back to the composer once nothing is left", async () => {
    render(BeforePostStrip, props());
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss settled decisions" }));
    capture.mockClear();

    await fireEvent.click(
      screen.getByRole("button", { name: "Dismiss people who might know more" }),
    );

    expect(ondismiss).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenCalledExactlyOnceWith("before_post_dismissed", {
      target_circle_id: CIRCLE_ID,
      section: "owners",
      decision_count: 0,
      owner_count: 2,
    });
  });
});
