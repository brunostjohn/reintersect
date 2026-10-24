import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { runRecords } from "./records";

const PULL_REQUEST_URL = "https://github.com/harbor/payments-api/pull/412";

const CONFIGURATION_URL = "https://github.com/harbor/payments-api/pull/413";

const REPOSITORY = {
  githubRepositoryId: "repo-1",
  owner: "harbor",
  name: "payments-api",
  pullRequestNumber: 412,
  pullRequestUrl: PULL_REQUEST_URL,
  pullRequestState: "open",
};

const reference = (provider: string, url: string, title: string) => ({
  provider,
  resource: { url, title, state: null },
});

describe("runRecords", () => {
  it("counts only the pull requests the coding sandbox opened as changes", () => {
    const { changes } = runRecords({
      repositories: [
        REPOSITORY,
        { ...REPOSITORY, githubRepositoryId: "repo-2", pullRequestUrl: null },
      ],
      configurationPullRequests: [
        {
          githubRepositoryId: "repo-1",
          pullRequestNumber: 413,
          pullRequestUrl: CONFIGURATION_URL,
          pullRequestState: null,
        },
      ],
      references: [],
    });

    expect(changes).toEqual([
      {
        kind: "pull_request",
        title: "harbor/payments-api#412",
        url: PULL_REQUEST_URL,
        state: Option.some("open"),
      },
      {
        kind: "pull_request",
        title: "harbor/payments-api#413",
        url: CONFIGURATION_URL,
        state: Option.none(),
      },
    ]);
  });

  it("keeps items the run only cited out of its changes", () => {
    const { changes, referenced } = runRecords({
      repositories: [],
      configurationPullRequests: [],
      references: [
        reference("Linear", "https://linear.app/harbor/issue/PAY-12", "Webhook retries"),
        reference("Github", "https://github.com/harbor/payments-api/pull/398", "Old retry attempt"),
        reference("Github", "https://github.com/harbor/payments-api/blob/main/README.md", "README"),
      ],
    });

    expect(changes).toEqual([]);
    expect(referenced).toEqual([
      {
        kind: "issue",
        title: "Webhook retries",
        url: "https://linear.app/harbor/issue/PAY-12",
        state: Option.none(),
      },
      {
        kind: "pull_request",
        title: "Old retry attempt",
        url: "https://github.com/harbor/payments-api/pull/398",
        state: Option.none(),
      },
      {
        kind: "reference",
        title: "README",
        url: "https://github.com/harbor/payments-api/blob/main/README.md",
        state: Option.none(),
      },
    ]);
  });

  it("lists a pull request it opened and also linked once, as a change", () => {
    const { changes, referenced } = runRecords({
      repositories: [REPOSITORY],
      configurationPullRequests: [],
      references: [
        reference("Github", PULL_REQUEST_URL, "Retry webhooks with backoff"),
        reference("Github", PULL_REQUEST_URL, "Retry webhooks with backoff"),
      ],
    });

    expect(changes.map(({ url }) => url)).toEqual([PULL_REQUEST_URL]);
    expect(referenced).toEqual([]);
  });
});
