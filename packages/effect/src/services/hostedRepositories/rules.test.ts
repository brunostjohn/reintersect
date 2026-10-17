import type { HostedRepositoryRecord } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Either, Option } from "effect";
import { HostedPushPlan, HostedRepositoryLocation, HostedRepositoryProviderChoice } from "./model";
import { githubRepositoryBaseName, githubRepositoryNameCandidates } from "./naming";
import { chooseHostedRepositoryProvider, mayUseHostedRepository, planHostedPush } from "./rules";

const TARGET = { installationId: "installation-1", owner: "acme" };

const repository = (overrides: Partial<HostedRepositoryRecord> = {}): HostedRepositoryRecord => ({
  id: "repository-1",
  workspaceId: "workspace-1",
  createdByMemberId: Option.some("member-creator"),
  kind: "AppSource",
  name: "oncall-handover",
  location: HostedRepositoryLocation.CodeStorage({ name: "development/workspace-1/repository-1" }),
  defaultBranch: "main",
  headSha: Option.none(),
  lastPushedAt: Option.none(),
  status: "Active",
  movedToId: Option.none(),
  linkedApp: Option.none(),
  createdAt: new Date("2026-10-17T09:00:00.000Z"),
  ...overrides,
});

const MAIN = { ref: "refs/heads/main", sha: "remote-main" };

describe("chooseHostedRepositoryProvider", () => {
  it("picks GitHub when the workspace's organization is ready", () => {
    expect(
      chooseHostedRepositoryProvider({
        github: Option.some(Either.right(TARGET)),
        codeStorageAvailable: true,
      }),
    ).toStrictEqual(HostedRepositoryProviderChoice.GitHub({ target: TARGET }));
  });

  it("falls back to code.storage and keeps the reason GitHub wasn't used", () => {
    expect(
      chooseHostedRepositoryProvider({
        github: Option.some(Either.left("app-not-installed")),
        codeStorageAvailable: true,
      }),
    ).toStrictEqual(
      HostedRepositoryProviderChoice.CodeStorage({
        githubUnavailableReason: Option.some("app-not-installed"),
      }),
    );
  });

  it("uses code.storage without a reason when GitHub wasn't asked for", () => {
    expect(
      chooseHostedRepositoryProvider({ github: Option.none(), codeStorageAvailable: true }),
    ).toStrictEqual(
      HostedRepositoryProviderChoice.CodeStorage({ githubUnavailableReason: Option.none() }),
    );
  });

  it("has nowhere to go when GitHub is unavailable and code.storage isn't configured", () => {
    expect(
      chooseHostedRepositoryProvider({
        github: Option.some(Either.left("missing-permission")),
        codeStorageAvailable: false,
      }),
    ).toStrictEqual(
      HostedRepositoryProviderChoice.Unavailable({
        githubUnavailableReason: Option.some("missing-permission"),
      }),
    );
  });
});

describe("planHostedPush", () => {
  it("bootstraps a row that never received a push when the remote is empty", () => {
    expect(planHostedPush({ repository: repository(), remoteHeads: [] })).toStrictEqual(
      HostedPushPlan.Bootstrap({ branch: "main" }),
    );
  });

  it("refuses the bootstrap when the remote already has other branches", () => {
    expect(
      planHostedPush({
        repository: repository(),
        remoteHeads: [{ ref: "refs/heads/experiment", sha: "other" }],
      }),
    ).toStrictEqual(HostedPushPlan.Refused({ reason: "not-empty" }));
  });

  it("refuses to recreate a default branch that disappeared after a push", () => {
    expect(
      planHostedPush({
        repository: repository({ headSha: Option.some("recorded") }),
        remoteHeads: [],
      }),
    ).toStrictEqual(HostedPushPlan.Refused({ reason: "branch-missing" }));
  });

  it("fast-forwards the default branch once it exists", () => {
    expect(
      planHostedPush({
        repository: repository({ headSha: Option.some("remote-main") }),
        remoteHeads: [MAIN],
      }),
    ).toStrictEqual(HostedPushPlan.FastForward({ branch: "main", remoteHead: "remote-main" }));
  });

  it.each(["Moving", "Moved", "Retired"] as const)(
    "refuses every push while the repository is %s",
    (status) => {
      expect(planHostedPush({ repository: repository({ status }), remoteHeads: [] })).toStrictEqual(
        HostedPushPlan.Refused({ reason: "inactive" }),
      );
      expect(
        planHostedPush({ repository: repository({ status }), remoteHeads: [MAIN] }),
      ).toStrictEqual(HostedPushPlan.Refused({ reason: "inactive" }));
    },
  );
});

describe("mayUseHostedRepository", () => {
  const linked = repository({
    linkedApp: Option.some({
      appId: "app-1",
      ownerMemberId: Option.some("member-owner"),
      archived: false,
    }),
  });

  it("lets workspace admins, the creator and the linked app's owner use it", () => {
    expect(mayUseHostedRepository({ repository: linked, memberId: "someone", role: "admin" })).toBe(
      true,
    );
    expect(mayUseHostedRepository({ repository: linked, memberId: "someone", role: "owner" })).toBe(
      true,
    );
    expect(
      mayUseHostedRepository({ repository: linked, memberId: "member-creator", role: "member" }),
    ).toBe(true);
    expect(
      mayUseHostedRepository({ repository: linked, memberId: "member-owner", role: "member" }),
    ).toBe(true);
  });

  it("keeps every other member out", () => {
    expect(
      mayUseHostedRepository({ repository: linked, memberId: "someone", role: "member" }),
    ).toBe(false);
    expect(
      mayUseHostedRepository({
        repository: repository({ createdByMemberId: Option.none() }),
        memberId: "member-creator",
        role: "member",
      }),
    ).toBe(false);
  });
});

describe("github repository names", () => {
  it("names the repository after the slug and suffixes conflicts from -2", () => {
    expect(githubRepositoryNameCandidates("On-call Handover").slice(0, 3)).toStrictEqual([
      "on-call-handover",
      "on-call-handover-2",
      "on-call-handover-3",
    ]);
  });

  it("falls back to a fixed name when nothing usable is left", () => {
    expect(githubRepositoryBaseName("  ...  ")).toBe("reintersect-app");
  });
});
