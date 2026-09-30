import { Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ConnectorMemoryEventSchema,
  ConnectorMemoryJobEventSchema,
  connectorMemoryDeduplicationId,
  connectorProviderOfRef,
  githubFileRef,
  githubIssueRef,
  githubJobRef,
  githubPullRequestRef,
  githubRepositoryRef,
  githubRunRef,
  githubWorkflowRef,
  granolaMeetingRef,
  linearCommentRef,
  linearCycleRef,
  linearIssueRef,
  linearProjectRef,
  parseGithubFileRef,
  parseGithubIssueRef,
  parseGithubJobRef,
  parseGithubPullRequestRef,
  parseGithubRepositoryRef,
  parseGithubRunRef,
  parseGithubWorkflowRef,
  parseGranolaApiNoteRef,
  parseGranolaDocumentRef,
  parseGranolaNoteRef,
  parseGranolaShareRef,
  parseLinearCommentRef,
  parseLinearCycleRef,
  parseLinearIssueRef,
  parseLinearProjectRef,
  parseReintersectAgentRef,
  parseReintersectCallRef,
  parseReintersectDecisionRef,
  parseReintersectPostRef,
  parseWebRef,
  reintersectAgentRef,
  reintersectCallRef,
  reintersectDecisionRef,
  reintersectPostRef,
  webRef,
} from "./connectorEvents";
import { connectorResourceRefDetails } from "./connectorResources";

const decode = Schema.decodeUnknownEither(ConnectorMemoryEventSchema);

const decodeJobEvent = Schema.decodeUnknownEither(ConnectorMemoryJobEventSchema);

describe("ConnectorMemoryEventSchema", () => {
  it("decodes a pull request event with its comments", () => {
    const decoded = decode({
      provider: "github",
      externalRef: "github:pr:reintersect/reintersect#12",
      eventId: "merged",
      action: "merged",
      title: "Add connector memories",
      body: "Reads pull requests into memory.",
      comments: [
        {
          author: { login: "brunostjohn" },
          body: "Looks good.",
          createdAt: "2026-09-17T10:00:00Z",
        },
      ],
      author: { login: "brunostjohn", name: "Bruno St John" },
      url: "https://github.com/reintersect/reintersect/pull/12",
      createdAt: "2026-09-16T10:00:00Z",
      updatedAt: "2026-09-17T10:05:00Z",
      github: {
        repositoryId: "8814",
        repositoryFullName: "reintersect/reintersect",
        number: 12,
      },
    });

    expect(decoded._tag).toBe("Right");
    expect(Either.getOrThrow(decoded).reintersectLinks).toStrictEqual([]);
  });

  it("refuses a provider it does not model", () => {
    const decoded = decode({
      provider: "jira",
      externalRef: "jira:issue:1",
      eventId: "created",
      action: "created",
      title: "",
      body: "",
      comments: [],
      author: {},
      url: "https://example.test",
      createdAt: "2026-09-16T10:00:00Z",
      updatedAt: "2026-09-16T10:00:00Z",
    });

    expect(decoded._tag).toBe("Left");
  });
});

describe("external references", () => {
  it("names a meeting by its note and the day it was created in UTC", () => {
    expect(granolaMeetingRef({ noteId: "note_1", createdAt: "2026-09-17T10:00:00.000Z" })).toBe(
      "granola:meeting:note_1:2026-09-17",
    );
    expect(granolaMeetingRef({ noteId: "note_1", createdAt: "2026-09-18T01:30:00+05:00" })).toBe(
      "granola:meeting:note_1:2026-09-17",
    );
  });
});

describe("ConnectorMemoryJobEventSchema", () => {
  it("decodes a Granola note pointer and refuses an event type it does not model", () => {
    const pointer = decodeJobEvent({
      _tag: "granolaNotePointer",
      externalRef: "granola:note:note_1",
      eventId: "evt_1",
      noteId: "note_1",
      eventType: "note.edited",
    });

    expect(pointer._tag).toBe("Right");
    expect(Either.getOrThrow(pointer)).toStrictEqual({
      _tag: "granolaNotePointer",
      externalRef: "granola:note:note_1",
      eventId: "evt_1",
      noteId: "note_1",
      eventType: "note.edited",
    });
    expect(
      decodeJobEvent({
        _tag: "granolaNotePointer",
        externalRef: "granola:note:note_1",
        eventId: "evt_1",
        noteId: "note_1",
        eventType: "note.deleted",
      })._tag,
    ).toBe("Left");
  });

  it("deduplicates an event by its reference and event id", () => {
    expect(
      connectorMemoryDeduplicationId({
        _tag: "granolaNotePointer",
        externalRef: "granola:note:note_1",
        eventId: "evt_1",
        noteId: "note_1",
        eventType: "note.generated",
      }),
    ).toBe("connector:granola:note:note_1:evt_1");
  });
});

describe("connectorProviderOfRef", () => {
  it("reads the provider from the first reference segment for every kind", () => {
    const githubRefs = [
      "github:pr:reintersect/reintersect#12",
      "github:repo:reintersect/reintersect",
      "github:workflow:reintersect/reintersect:ci.yml",
      "github:run:reintersect/reintersect:456:2",
      "github:job:reintersect/reintersect:456:789",
    ];
    const linearRefs = [
      "linear:issue:ABC-123",
      "linear:project:f66c7ae332ee",
      "linear:cycle:ENG-12",
      "linear:comment:ABC-123:cmt_1",
    ];

    for (const ref of githubRefs) {
      expect(connectorProviderOfRef(ref)).toStrictEqual(Option.some("Github"));
    }
    for (const ref of linearRefs) {
      expect(connectorProviderOfRef(ref)).toStrictEqual(Option.some("Linear"));
    }
    expect(connectorProviderOfRef("granola:note:note_1")).toStrictEqual(Option.some("Granola"));
    expect(connectorProviderOfRef("web:https://example.com/a")).toStrictEqual(Option.some("Web"));
    expect(connectorProviderOfRef("reintersect:post:post_1")).toStrictEqual(
      Option.some("Reintersect"),
    );
    expect(connectorProviderOfRef("notion:page:1")).toStrictEqual(Option.none());
    expect(connectorProviderOfRef("")).toStrictEqual(Option.none());
  });
});

describe("GitHub reference round trips", () => {
  const repositoryFullName = "reintersect/reintersect";

  it("round trips a repository reference", () => {
    const ref = githubRepositoryRef(repositoryFullName);

    expect(ref).toBe("github:repo:reintersect/reintersect");
    expect(parseGithubRepositoryRef(ref)).toStrictEqual(Option.some(repositoryFullName));
    expect(parseGithubRepositoryRef("github:pr:reintersect/reintersect#12")).toStrictEqual(
      Option.none(),
    );
  });

  it("round trips a pull request reference", () => {
    const ref = githubPullRequestRef({ repositoryFullName, number: 12 });

    expect(ref).toBe("github:pr:reintersect/reintersect#12");
    expect(parseGithubPullRequestRef(ref)).toStrictEqual(
      Option.some({ repositoryFullName, number: 12 }),
    );
    expect(parseGithubPullRequestRef("linear:issue:ABC-123")).toStrictEqual(Option.none());
  });

  it("round trips an issue reference and keeps it apart from a pull request", () => {
    const ref = githubIssueRef({ repositoryFullName, number: 42 });

    expect(ref).toBe("github:issue:reintersect/reintersect#42");
    expect(parseGithubIssueRef(ref)).toStrictEqual(Option.some({ repositoryFullName, number: 42 }));
    expect(parseGithubIssueRef("github:pr:reintersect/reintersect#42")).toStrictEqual(
      Option.none(),
    );
    expect(parseGithubPullRequestRef(ref)).toStrictEqual(Option.none());
  });

  it("round trips a file reference with a nested path", () => {
    const path = "packages/effect/src/schema/externalReferences/github.ts";
    const ref = githubFileRef({ repositoryFullName, ref: "dev", path });

    expect(ref).toBe(`github:file:reintersect/reintersect:dev:${path}`);
    expect(parseGithubFileRef(ref)).toStrictEqual(
      Option.some({ repositoryFullName, ref: "dev", path }),
    );
    expect(parseGithubFileRef("github:repo:reintersect/reintersect")).toStrictEqual(Option.none());
  });

  it("round trips a workflow reference by file name and by numeric id", () => {
    for (const workflowId of ["ci.yml", "_build.yaml", "1866403"]) {
      const ref = githubWorkflowRef({ repositoryFullName, workflowId });

      expect(ref).toBe(`github:workflow:reintersect/reintersect:${workflowId}`);
      expect(parseGithubWorkflowRef(ref)).toStrictEqual(
        Option.some({ repositoryFullName, workflowId }),
      );
    }
    expect(parseGithubWorkflowRef("github:run:reintersect/reintersect:456")).toStrictEqual(
      Option.none(),
    );
  });

  it("round trips a run reference with and without an attempt", () => {
    const latest = githubRunRef({ repositoryFullName, runId: 456 });
    const attempt = githubRunRef({ repositoryFullName, runId: 456, attempt: 2 });

    expect(latest).toBe("github:run:reintersect/reintersect:456");
    expect(attempt).toBe("github:run:reintersect/reintersect:456:2");
    expect(parseGithubRunRef(latest)).toStrictEqual(
      Option.some({ repositoryFullName, runId: 456 }),
    );
    expect(parseGithubRunRef(attempt)).toStrictEqual(
      Option.some({ repositoryFullName, runId: 456, attempt: 2 }),
    );
    expect(parseGithubRunRef("github:run:reintersect/reintersect:0")).toStrictEqual(Option.none());
    expect(parseGithubRunRef("github:run:reintersect/reintersect:9007199254740993")).toStrictEqual(
      Option.none(),
    );
    expect(parseGithubRunRef("github:job:reintersect/reintersect:456:789")).toStrictEqual(
      Option.none(),
    );
  });

  it("round trips a job reference and keeps it apart from a run attempt", () => {
    const ref = githubJobRef({ repositoryFullName, runId: 456, jobId: 789 });

    expect(ref).toBe("github:job:reintersect/reintersect:456:789");
    expect(parseGithubJobRef(ref)).toStrictEqual(
      Option.some({ repositoryFullName, runId: 456, jobId: 789 }),
    );
    expect(parseGithubJobRef("github:run:reintersect/reintersect:456:2")).toStrictEqual(
      Option.none(),
    );
  });
});

describe("Linear reference round trips", () => {
  it("round trips an issue reference", () => {
    expect(linearIssueRef("ABC-123")).toBe("linear:issue:ABC-123");
    expect(parseLinearIssueRef("linear:issue:ABC-123")).toStrictEqual(Option.some("ABC-123"));
    expect(parseLinearIssueRef("github:pr:reintersect/reintersect#12")).toStrictEqual(
      Option.none(),
    );
  });

  it("round trips a project reference by its slug id", () => {
    expect(linearProjectRef("f66c7ae332ee")).toBe("linear:project:f66c7ae332ee");
    expect(parseLinearProjectRef("linear:project:f66c7ae332ee")).toStrictEqual(
      Option.some("f66c7ae332ee"),
    );
    expect(parseLinearProjectRef("linear:cycle:ENG-12")).toStrictEqual(Option.none());
  });

  it("round trips a cycle reference by its team and number", () => {
    expect(linearCycleRef("ENG-12")).toBe("linear:cycle:ENG-12");
    expect(parseLinearCycleRef("linear:cycle:ENG-12")).toStrictEqual(Option.some("ENG-12"));
    expect(parseLinearCycleRef("linear:issue:ABC-123")).toStrictEqual(Option.none());
  });

  it("round trips a comment sub-reference under its issue", () => {
    const ref = linearCommentRef({ identifier: "ABC-123", commentId: "cmt_1" });

    expect(ref).toBe("linear:comment:ABC-123:cmt_1");
    expect(parseLinearCommentRef(ref)).toStrictEqual(
      Option.some({ identifier: "ABC-123", commentId: "cmt_1" }),
    );
    expect(parseLinearCommentRef("linear:issue:ABC-123")).toStrictEqual(Option.none());
  });
});

describe("Granola reference parsers", () => {
  it("reads a note id back out of a Granola note and meeting reference", () => {
    expect(parseGranolaNoteRef("granola:note:note_1")).toStrictEqual(Option.some("note_1"));
    expect(parseGranolaNoteRef("granola:meeting:note_1:2026-09-17")).toStrictEqual(
      Option.some("note_1"),
    );
    expect(parseGranolaNoteRef("linear:issue:ABC-123")).toStrictEqual(Option.none());
  });

  it("only hands the API a note id it can read", () => {
    expect(parseGranolaApiNoteRef("granola:note:not_1d3tmYTlCICgjy")).toStrictEqual(
      Option.some("not_1d3tmYTlCICgjy"),
    );
    expect(parseGranolaApiNoteRef("granola:meeting:not_1d3tmYTlCICgjy:2026-01-27")).toStrictEqual(
      Option.some("not_1d3tmYTlCICgjy"),
    );
    expect(parseGranolaApiNoteRef("granola:note:note_1")).toStrictEqual(Option.none());
    expect(
      parseGranolaApiNoteRef("granola:note:f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c"),
    ).toStrictEqual(Option.none());
  });

  it("reads a document id back out of a Granola share reference", () => {
    expect(
      parseGranolaDocumentRef("granola:doc:b383cc51-5acb-4218-81ce-b4ad668881e1"),
    ).toStrictEqual(Option.some("b383cc51-5acb-4218-81ce-b4ad668881e1"));
    expect(parseGranolaDocumentRef("granola:note:not_1d3tmYTlCICgjy")).toStrictEqual(Option.none());
  });

  it("reads a share token back out of a Granola share reference", () => {
    expect(
      parseGranolaShareRef("granola:share:7c874ba8-daeb-4dd2-b395-5ee2d4c55118"),
    ).toStrictEqual(Option.some("7c874ba8-daeb-4dd2-b395-5ee2d4c55118"));
    expect(parseGranolaShareRef("granola:doc:b383cc51-5acb-4218-81ce-b4ad668881e1")).toStrictEqual(
      Option.none(),
    );
    expect(parseGranolaShareRef("granola:share:fabia-moment-vol-3")).toStrictEqual(Option.none());
  });
});

describe("connectorResourceRefDetails", () => {
  it("names every provider from the reference alone", () => {
    expect(
      connectorResourceRefDetails({
        provider: "Github",
        externalRef: "github:pr:reintersect/reintersect#12",
        url: "https://github.com/reintersect/reintersect/pull/12",
      }),
    ).toStrictEqual({
      _tag: "github",
      kind: "pull_request",
      repositoryFullName: "reintersect/reintersect",
      number: 12,
    });
    expect(
      connectorResourceRefDetails({
        provider: "Linear",
        externalRef: "linear:issue:ABC-123",
        url: "https://linear.app/reintersect/issue/ABC-123",
      }),
    ).toStrictEqual({ _tag: "linear", kind: "issue", identifier: "ABC-123" });
    expect(
      connectorResourceRefDetails({
        provider: "Granola",
        externalRef: "granola:meeting:note_1:2026-09-17",
        url: "https://notes.granola.ai/d/note_1",
      }),
    ).toStrictEqual({ _tag: "granola", noteId: "note_1", folderIds: [] });
  });

  it("stamps the kind on every reference", () => {
    expect(
      connectorResourceRefDetails({
        provider: "Github",
        externalRef: "github:repo:reintersect/reintersect",
        url: "https://github.com/reintersect/reintersect",
      }),
    ).toStrictEqual({
      _tag: "github",
      kind: "repository",
      repositoryFullName: "reintersect/reintersect",
    });
    expect(
      connectorResourceRefDetails({
        provider: "Github",
        externalRef: "github:workflow:reintersect/reintersect:ci.yml",
        url: "https://github.com/reintersect/reintersect/actions/workflows/ci.yml",
      }),
    ).toStrictEqual({
      _tag: "github",
      kind: "workflow",
      repositoryFullName: "reintersect/reintersect",
      workflowId: "ci.yml",
    });
    expect(
      connectorResourceRefDetails({
        provider: "Github",
        externalRef: "github:run:reintersect/reintersect:456:2",
        url: "https://github.com/reintersect/reintersect/actions/runs/456/attempts/2",
      }),
    ).toStrictEqual({
      _tag: "github",
      kind: "run",
      repositoryFullName: "reintersect/reintersect",
      runId: 456,
      attempt: 2,
    });
    expect(
      connectorResourceRefDetails({
        provider: "Github",
        externalRef: "github:job:reintersect/reintersect:456:789",
        url: "https://github.com/reintersect/reintersect/actions/runs/456/job/789",
      }),
    ).toStrictEqual({
      _tag: "github",
      kind: "job",
      repositoryFullName: "reintersect/reintersect",
      runId: 456,
      jobId: 789,
    });
    expect(
      connectorResourceRefDetails({
        provider: "Linear",
        externalRef: "linear:project:f66c7ae332ee",
        url: "https://linear.app/reintersect/project/memory-extras-f66c7ae332ee",
      }),
    ).toStrictEqual({ _tag: "linear", kind: "project", identifier: "f66c7ae332ee" });
    expect(
      connectorResourceRefDetails({
        provider: "Linear",
        externalRef: "linear:cycle:ENG-12",
        url: "https://linear.app/reintersect/team/ENG/cycle/12",
      }),
    ).toStrictEqual({ _tag: "linear", kind: "cycle", identifier: "ENG-12" });
    expect(
      connectorResourceRefDetails({
        provider: "Linear",
        externalRef: "linear:comment:ABC-123:cmt_1",
        url: "https://linear.app/reintersect/issue/ABC-123#comment-cmt_1",
      }),
    ).toStrictEqual({
      _tag: "linear",
      kind: "comment",
      identifier: "ABC-123",
      commentId: "cmt_1",
    });
  });
});

describe("web and Reintersect reference round trips", () => {
  it("keeps the normalized url after the web prefix", () => {
    const ref = webRef("https://example.com/a?b=1");

    expect(ref).toBe("web:https://example.com/a?b=1");
    expect(parseWebRef(ref)).toStrictEqual(Option.some("https://example.com/a?b=1"));
  });

  it.each(["web:", "web:ftp://example.com", "github:repo:acme/widgets"])(
    "rejects %s as a web reference",
    (ref) => {
      expect(parseWebRef(ref)).toStrictEqual(Option.none());
    },
  );

  it("round trips each Reintersect kind", () => {
    expect(reintersectPostRef("post_1")).toBe("reintersect:post:post_1");
    expect(parseReintersectPostRef(reintersectPostRef("post_1"))).toStrictEqual(
      Option.some("post_1"),
    );
    expect(reintersectDecisionRef("dec_1")).toBe("reintersect:decision:dec_1");
    expect(parseReintersectDecisionRef(reintersectDecisionRef("dec_1"))).toStrictEqual(
      Option.some("dec_1"),
    );
    expect(reintersectAgentRef("conv_1")).toBe("reintersect:agent:conv_1");
    expect(parseReintersectAgentRef(reintersectAgentRef("conv_1"))).toStrictEqual(
      Option.some("conv_1"),
    );
    expect(reintersectCallRef("call_1")).toBe("reintersect:call:call_1");
    expect(parseReintersectCallRef(reintersectCallRef("call_1"))).toStrictEqual(
      Option.some("call_1"),
    );
  });

  it("keeps the Reintersect kinds apart", () => {
    expect(parseReintersectPostRef(reintersectDecisionRef("dec_1"))).toStrictEqual(Option.none());
    expect(parseReintersectDecisionRef(reintersectAgentRef("conv_1"))).toStrictEqual(Option.none());
    expect(parseReintersectAgentRef(reintersectPostRef("post_1"))).toStrictEqual(Option.none());
    expect(parseReintersectCallRef(reintersectPostRef("post_1"))).toStrictEqual(Option.none());
    expect(parseReintersectPostRef(reintersectCallRef("call_1"))).toStrictEqual(Option.none());
  });
});
