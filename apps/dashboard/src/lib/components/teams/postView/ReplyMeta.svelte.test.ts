import { m } from "@reintersect/copy/messages";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorIdentity } from "$lib/identity/actorIdentity";
import ReplyMeta from "./ReplyMeta.svelte";

vi.mock("$lib/utils", () => ({
  dev: false,
  wrapApollo: (key?: string | null) => (key ? `https://apollo.test/${key}` : undefined),
}));

const OPTIONS = { fallbackId: "fallback-1" };
const CREATED_AT = Date.UTC(2026, 8, 28, 14);

const MEMBER = actorIdentity(
  {
    id: "member-1",
    kind: "member",
    member: { id: "member-1", user: { name: "Grace Hopper", firstName: "Grace" } },
  },
  OPTIONS,
);

const SLACK_AUTHOR = actorIdentity(
  {
    id: "actor-1",
    kind: "external",
    displayName: "Aaron Boodman",
    sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
  },
  OPTIONS,
);

const rowChildren = (container: HTMLElement) =>
  Array.from(container.firstElementChild?.children ?? []);

afterEach(() => {
  cleanup();
});

describe("ReplyMeta", () => {
  it("orders name, qualifier chips, timestamp, then trailing state", () => {
    const { container } = render(ReplyMeta, {
      author: SLACK_AUTHOR,
      createdAt: CREATED_AT,
      editedAt: CREATED_AT + 60_000,
      internal: true,
      unread: true,
      live: false,
    });
    const [name, workspace, internal, timestamp, edited, unread] = rowChildren(container);

    expect(name?.textContent?.trim()).toBe("Aaron Boodman");
    expect(workspace?.textContent?.trim()).toBe(
      m.connect_authors_subtitle_slack({ workspace: "Rocicorp" }),
    );
    expect(internal?.textContent?.trim()).toBe(m.connect_composer_internal_badge());
    expect(timestamp?.querySelector("time")).not.toBeNull();
    expect(edited?.textContent?.trim()).toBe(m.sidebar_chrome_edited_label());
    expect(unread?.textContent?.trim()).toBe(m.common_labels_new_badge());
  });

  it("gives the Internal and New chips the same height and centring", () => {
    const { container } = render(ReplyMeta, {
      author: MEMBER,
      createdAt: CREATED_AT,
      internal: true,
      unread: true,
      live: false,
    });
    const children = rowChildren(container);
    const internal = children.find(
      (child) => child.textContent?.trim() === m.connect_composer_internal_badge(),
    );
    const unread = children.at(-1);

    for (const chip of [internal, unread]) {
      expect(chip?.classList.contains("h-5")).toBe(true);
      expect(chip?.classList.contains("items-center")).toBe(true);
    }
  });

  it("shows only the name and timestamp for a read, shared member reply", () => {
    const { container } = render(ReplyMeta, {
      author: MEMBER,
      createdAt: CREATED_AT,
      editedAt: null,
      internal: false,
      unread: false,
      live: false,
    });
    const children = rowChildren(container);

    expect(children).toHaveLength(2);
    expect(children[0]?.textContent?.trim()).toBe("Grace Hopper");
    expect(children[1]?.querySelector("time")).not.toBeNull();
  });
});
