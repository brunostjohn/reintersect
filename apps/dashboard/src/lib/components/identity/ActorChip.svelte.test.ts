import { m } from "@reintersect/copy/messages";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorIdentity } from "$lib/identity/actorIdentity";
import { useAgentNoun } from "$lib/preferences";
import ActorChip from "./ActorChip.svelte";

vi.mock("$lib/utils", () => ({
  wrapApollo: (key?: string | null) => (key ? `https://apollo.test/${key}` : undefined),
}));

const OPTIONS = { fallbackId: "fallback-1" };

const MEMBER = actorIdentity(
  {
    id: "member-1",
    kind: "member",
    member: { id: "member-1", user: { name: "Ada Lovelace", firstName: "Ada" } },
  },
  OPTIONS,
);

const APP = actorIdentity(
  { id: "app-1", kind: "app", appStream: { id: "stream-1", name: "GitHub" } },
  OPTIONS,
);

const AGENT = actorIdentity({ id: "reintersect", kind: "agent" }, OPTIONS);

afterEach(() => {
  cleanup();
});

describe("ActorChip", () => {
  it("renders the app chip for an app", () => {
    const { container } = render(ActorChip, { identity: APP });

    expect(container.textContent?.trim()).toBe(m.circles_apps_app_chip());
  });

  it("renders the agent bot icon labelled with the member's noun for an agent", () => {
    const { getByRole } = render(ActorChip, { identity: AGENT });

    expect(getByRole("img", { name: useAgentNoun().title })).toBeTruthy();
  });

  it("renders nothing for a member", () => {
    const { container } = render(ActorChip, { identity: MEMBER });

    expect(container.textContent?.trim()).toBe("");
    expect(container.querySelector("span")).toBeNull();
  });
});
