import type { QueryResultType } from "@reintersect/database/zero";
import type { developerQueries } from "#queries/developer";
import { describe, expect, expectTypeOf, it } from "vitest";
import { schema } from "#schema";

describe("dashboard Zero schema", () => {
  it("keeps decision processing metadata out of the client schema", () => {
    const runColumns = schema.tables.teamMessageBoardPostDecisionRun.columns;
    const decisionColumns = schema.tables.teamMessageBoardPostDecision.columns;
    const privateRunFields = [
      "anchorReplyId",
      "failureCode",
      "pipelineVersion",
      "gatherVersion",
      "extractionPromptVersion",
      "extractionModel",
      "compositionPromptVersion",
      "compositionModel",
    ];

    expect(schema.tables).not.toHaveProperty("teamMessageBoardPostDecisionRunPrivate");
    for (const field of privateRunFields) {
      expect(runColumns).not.toHaveProperty(field);
    }
    expect(runColumns).toHaveProperty("completedAt");
    expect(decisionColumns).not.toHaveProperty("documentText");
    expect(decisionColumns).not.toHaveProperty("contextText");
    expect(decisionColumns).toHaveProperty("summaryText");
  });

  it("keeps the sandbox ingress credential out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("memberAgentConversationCodingSandboxSecret");
    expect(schema.tables).toHaveProperty("memberAgentConversationCodingPreview");
  });

  it("keeps stored review patches out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("memberAgentConversationCodingReviewSnapshot");
    expect(schema.tables).toHaveProperty("memberAgentConversationCodingRepository");
  });

  it("keeps harness sessions and harness task chunks out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("memberAgentConversationHarnessSession");
    expect(schema.tables).not.toHaveProperty("memberAgentConversationTaskOutputChunk");
    expect(schema.tables).toHaveProperty("memberAgentConversationTask");
  });

  it("keeps Slack import credentials, the download queue and bookmark links out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("chatImportPrivate");
    expect(schema.tables).not.toHaveProperty("chatImportFile");
    expect(schema.tables).not.toHaveProperty("chatImportBookmark");
    expect(schema.tables).toHaveProperty("chatImport");
    expect(schema.tables).toHaveProperty("chatImportPerson");
    expect(schema.tables).toHaveProperty("chatArchiveMessage");
  });

  it("keeps Connect chat secrets, raw events and viewer sessions out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("connectChatInstallation");
    expect(schema.tables).not.toHaveProperty("connectChatInstallationSecret");
    expect(schema.tables).not.toHaveProperty("connectChatEvent");
    expect(schema.tables).not.toHaveProperty("connectChatPeerSecret");
    expect(schema.tables).not.toHaveProperty("connectViewerSession");
    expect(schema.tables).toHaveProperty("connectChannelMember");
    expect(schema.tables).toHaveProperty("teamConnectionPeer");
  });

  it("keeps public link snapshots out of the client schema", () => {
    expect(schema.tables).not.toHaveProperty("publicLinkSnapshot");
    expect(schema.tables).toHaveProperty("publicLink");
  });

  it("synchronizes the Better Auth API-key table directly", () => {
    expect(schema.tables).toHaveProperty("apikey");
    expect(schema.tables.apikey.columns).toHaveProperty("metadata");
  });

  it("exposes stored metadata for strict dashboard scoping", () => {
    expectTypeOf<QueryResultType<typeof developerQueries.apiKeys>[number]>().toHaveProperty(
      "metadata",
    );
    expectTypeOf<QueryResultType<typeof developerQueries.apiKeys>[number]>().toHaveProperty(
      "enabled",
    );
  });
});
