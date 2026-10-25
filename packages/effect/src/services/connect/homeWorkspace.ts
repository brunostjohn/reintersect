import { Config } from "effect";

export const homeOrganizationId = Config.string("REINTERSECT_HOME_ORGANIZATION_ID");

export const homeWorkspace = Config.option(
  Config.all({
    organizationId: homeOrganizationId,
    memberId: Config.string("REINTERSECT_HOME_MEMBER_ID"),
  }),
);
