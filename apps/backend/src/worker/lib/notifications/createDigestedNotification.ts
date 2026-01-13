import { Schema } from "effect";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { CreateDigestedNotificationJobOptions } from "./types";
import { DigestOptions } from "./types";

export const createDigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  Digest extends DigestOptions,
>({
  id,
  payload,
  membersToNotify,
  digest,
  createFirst,
  createDigested,
  extractGroupId,
  extractId,
}: CreateDigestedNotificationJobOptions<
  Id,
  Fields,
  MembersErrors,
  MembersDependencies,
  CreateFirstErrors,
  CreateFirstDependencies,
  CreateDigestedErrors,
  CreateDigestedDependencies,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies,
  ExtractIdErrors,
  ExtractIdDependencies,
  Digest
>) =>
  ({
    id,
    payload,
  }) as const;
