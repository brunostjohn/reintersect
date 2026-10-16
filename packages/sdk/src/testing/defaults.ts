import type { TestInstall, TestViewer, ViewerRole } from "./types";
import { pipe, String } from "effect";

export const TEST_SIGNING_SECRET = "whsec_cmVpbnRlcnNlY3QtdGVzdGluZy1zaWduaW5nLWtleSE=";

export const TEST_APP_ID = "app_test";

export const TEST_INSTALL_TOKEN = "reiapp_test";

export const TEST_INTERACTION_TOKEN = "reiint_test";

export const TEST_CONVERSATION_ID = "conv_test";

export const TEST_CIRCLE_ID = "circle_test";

export const TEST_CONVERSATION_TITLE = "Test conversation";

export const TEST_APP_URL = "https://app.reintersect.test";

const INTERACTION_TOKEN_PREFIX = "reiinv_";

export const interactionTokenOf = (invocationId: string) =>
  `${INTERACTION_TOKEN_PREFIX}${invocationId}`;

export const invocationIdOf = (interactionToken: string) =>
  interactionToken.replace(INTERACTION_TOKEN_PREFIX, "");

export interface TestViewerOptions {
  readonly memberId?: string;
  readonly role?: ViewerRole;
}

export const testViewer = (name: string, options: TestViewerOptions = {}): TestViewer => ({
  memberId:
    options.memberId ??
    `member_${pipe(name, String.trim, String.toLowerCase, String.replaceAll(" ", "_"))}`,
  name,
  role: options.role ?? "member",
});

export const DEFAULT_ACTOR = testViewer("Ada");

export const DEFAULT_INSTALL: TestInstall = {
  id: "inst_test",
  workspaceId: "ws_test",
  kind: "workspace",
};
