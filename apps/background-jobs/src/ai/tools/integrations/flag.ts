import type { IntegrationTurnUser } from "./types";
import { evaluateOrganizationFlag } from "#memory/flag";

export const INTEGRATIONS_FLAG = "integrations";

export const integrationsEnabled = ({ orgId, userId }: IntegrationTurnUser) =>
  evaluateOrganizationFlag({ flag: INTEGRATIONS_FLAG, organizationId: orgId, userId });
