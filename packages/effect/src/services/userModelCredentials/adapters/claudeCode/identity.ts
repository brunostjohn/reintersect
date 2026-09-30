import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { ModelAccountKind } from "@reintersect/database";
import { Effect, Option, Record, String } from "effect";
import {
  claudePlan,
  fetchClaudeProfile,
} from "#services/userModelCredentials/adapters/claudeCode/profile";

const CLAUDE_ACCOUNT_KINDS: Record.ReadonlyRecord<string, ModelAccountKind> = {
  claude_free: ModelAccountKind.Personal,
  claude_pro: ModelAccountKind.Personal,
  claude_max: ModelAccountKind.Personal,
  claude_team: ModelAccountKind.Organization,
  claude_enterprise: ModelAccountKind.Organization,
};

export const fetchClaudeCodeIdentity = Effect.fn("ClaudeCodeAdapter.fetchIdentity")(function* ({
  accessToken,
}: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">) {
  const profile = yield* fetchClaudeProfile(accessToken);

  return Option.map(profile.organization, (organization) => {
    const plan = claudePlan(organization);

    return {
      organizationId: Option.filter(organization.uuid, String.isNonEmpty),
      organizationName: Option.filter(organization.name, String.isNonEmpty),
      kind: Option.flatMap(organization.organization_type, (organizationType) =>
        Record.get(CLAUDE_ACCOUNT_KINDS, organizationType),
      ),
      planType: Option.map(plan, (details) => details.planType),
      planName: Option.map(plan, (details) => details.planName),
    };
  });
});
