import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { AppSourceRepository, HostedRepositorySummary } from "./hostedRepositories.ts";

const SUMMARY = {
  repositoryId: "repository-1",
  kind: "AppSource",
  name: "oncall-handover",
  provider: "code_storage",
  defaultBranch: "main",
  headSha: null,
  lastPushedAt: null,
  moving: false,
  appId: null,
};

describe("hosted repository transcript summaries", () => {
  it("decodes a stored repository without a page and one stored with a url", () => {
    const decode = Schema.decodeUnknownOption(HostedRepositorySummary);

    expect(decode({ ...SUMMARY, url: null })).toStrictEqual(Option.some({ ...SUMMARY, url: null }));
    expect(
      Option.map(
        decode({ ...SUMMARY, url: "https://reintersect.code.storage/development/w/r.git" }),
        ({ url }) => url,
      ),
    ).toStrictEqual(Option.some("https://reintersect.code.storage/development/w/r.git"));
  });

  it("decodes an app's source repository without a page", () => {
    const source = {
      repositoryId: "repository-1",
      provider: "code_storage",
      url: null,
      defaultBranch: "main",
    };

    expect(Schema.decodeUnknownOption(AppSourceRepository)(source)).toStrictEqual(
      Option.some(source),
    );
  });
});
