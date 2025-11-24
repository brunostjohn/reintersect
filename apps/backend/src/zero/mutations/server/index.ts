import { SessionContext } from "@/zero";
import { createPostServerMutators } from "./post";
import { createReactionServerMutators } from "./reaction";
import { createMessageServerMutators } from "./message";
import { createCommentServerMutators } from "./comment";
import { createMemberServerMutators } from "./member";
import { createTeamServerMutators } from "./team";
import { createTeamMemberServerMutators } from "./teamMember";
import { createOrgServerMutators } from "./org";
import { createNotificationsServerMutators } from "./notifications";
import { createSearchServerMutators } from "./searches";
import { convertToServerFunctionMutators } from "../effectServerHelpers";
import type { CustomMutatorDefs } from "../effectServerHelpers";

export const createServerMutators = (session: SessionContext) =>
  convertToServerFunctionMutators({
    ...createPostServerMutators(session),
    ...createReactionServerMutators(session),
    ...createMessageServerMutators(session),
    ...createCommentServerMutators(session),
    ...createMemberServerMutators(session),
    ...createTeamServerMutators(session),
    ...createTeamMemberServerMutators(session),
    ...createOrgServerMutators(session),
    ...createNotificationsServerMutators(session),
    ...createSearchServerMutators(session),
  } satisfies CustomMutatorDefs);
