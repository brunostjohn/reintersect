import type { MemoryLinkedRecord } from "#memory/sourceLinks";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, HashSet, Option } from "effect";
import {
  firstPostMemoryRun,
  postEntryLinks,
  postRunEnd,
  postRunReadScopes,
} from "#memory/postFirewall";

const ORGANIZATION_ID = "org-1";
const TEAM_ID = "circle-1";

const entry = (eventId: string) => ({ eventId, text: `text of ${eventId}` });

const ENTRIES = [entry("post"), entry("e1"), entry("e2"), entry("e3"), entry("e4")];

describe("firstPostMemoryRun", () => {
  it("keeps the whole window in one open run outside a connected circle", () => {
    expect(firstPostMemoryRun(ENTRIES, Option.none())).toStrictEqual({
      entries: ENTRIES,
      next: Option.none(),
      run: "open",
    });
  });

  it("stops a shared run at the first entry that stays in this workspace", () => {
    const local = Option.some(HashSet.make("e2", "e3"));

    expect(firstPostMemoryRun(ENTRIES, local)).toStrictEqual({
      entries: [entry("post"), entry("e1")],
      next: Option.some(entry("e2")),
      run: "shared",
    });
    expect(firstPostMemoryRun(ENTRIES.slice(2), local)).toStrictEqual({
      entries: [entry("e2"), entry("e3")],
      next: Option.some(entry("e4")),
      run: "local",
    });
    expect(firstPostMemoryRun(ENTRIES.slice(4), local)).toStrictEqual({
      entries: [entry("e4")],
      next: Option.none(),
      run: "shared",
    });
  });

  it("keeps a conversation that never crosses in one local run", () => {
    const local = Option.some(HashSet.make("post", "e1", "e2", "e3", "e4"));

    expect(firstPostMemoryRun(ENTRIES, local)).toMatchObject({
      entries: ENTRIES,
      next: Option.none(),
      run: "local",
    });
  });
});

describe("postRunEnd", () => {
  const events = [{ id: "e1" }, { id: "agent" }, { id: "e2" }, { id: "e3" }];

  it("ends the run on the event just before the next run, agent replies included", () => {
    expect(postRunEnd(events, Option.some({ eventId: "e2" }))).toStrictEqual(
      Option.some({ id: "agent" }),
    );
  });

  it("ends on the post itself when the next run starts at the first reply", () => {
    expect(postRunEnd(events, Option.some({ eventId: "e1" }))).toStrictEqual(Option.none());
  });

  it("ends on the last event when nothing follows", () => {
    expect(postRunEnd(events, Option.none())).toStrictEqual(Option.some({ id: "e3" }));
  });
});

describe("postRunReadScopes", () => {
  const circle = { kind: "circle", organizationId: ORGANIZATION_ID, teamId: TEAM_ID };
  const workspace = { kind: "workspace", organizationId: ORGANIZATION_ID };

  it("reads the circle alone for a shared run and the workspace alone for a local run", () => {
    const options = { organizationId: ORGANIZATION_ID, teamId: TEAM_ID };

    expect(postRunReadScopes({ ...options, run: "open" })).toStrictEqual([circle, workspace]);
    expect(postRunReadScopes({ ...options, run: "shared" })).toStrictEqual([circle]);
    expect(postRunReadScopes({ ...options, run: "local" })).toStrictEqual([workspace]);
  });
});

describe("postEntryLinks", () => {
  const issueUrl = "https://linear.app/reintersect/issue/REI-123";
  const issue: MemoryLinkedRecord = {
    about: "The digest window moves to Friday.",
    connectorResourceId: "resource-issue",
    excerpt: null,
    externalRef: "linear:issue:REI-123",
    heading: `REI-123 · Move the digest window (${issueUrl})`,
    kind: "issue",
    publicContent: false,
    publicHeading: `REI-123 (${issueUrl})`,
    site: null,
    source: "Linear",
    url: issueUrl,
  };
  const links = HashMap.make(["e1", [issue]], ["e2", [issue]]);
  const shared = { ...issue, about: null, heading: `REI-123 (${issueUrl})` };

  it("keeps a connector's details outside a connected circle", () => {
    expect(postEntryLinks({ firewall: Option.none(), key: "e1", links })).toStrictEqual([issue]);
  });

  it("keeps only the link on an entry that crosses and everything on one that stays local", () => {
    const firewall = Option.some(HashSet.make("e2"));

    expect(postEntryLinks({ firewall, key: "e1", links })).toStrictEqual([shared]);
    expect(postEntryLinks({ firewall, key: "e2", links })).toStrictEqual([issue]);
  });
});
