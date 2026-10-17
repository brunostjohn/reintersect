import type { AppObjectsAccess } from "./types";
import { Option } from "effect";

const installFilter = (devMemberId: string | undefined) =>
  Option.match(Option.fromNullable(devMemberId), {
    onNone: () => 'installKind = "workspace"',
    onSome: (memberId) =>
      `(installKind = "workspace" OR devMemberId = ${JSON.stringify(memberId)})`,
  });

export const appObjectsAccessFilter = ({ circleIds, devMemberId, orgId }: AppObjectsAccess) =>
  `orgId = ${JSON.stringify(orgId)} AND ${installFilter(devMemberId)} AND (visibility = "workspace" OR circleIds IN ${JSON.stringify(circleIds)})`;
