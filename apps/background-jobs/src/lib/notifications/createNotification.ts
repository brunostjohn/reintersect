import type { Schema } from "effect";
import type { LayersProvidedByMainLive } from "@/layers";
import type {
  CreateDigestedNotificationJobOptions,
  CreateNotificationJobOptions,
  DigestDuration,
} from "./types";
import { createDigestedNotification } from "@/lib/notifications/createDigestedNotification";
import { createUndigestedNotification } from "@/lib/notifications/createUndigestedNotification";

export const createNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLive,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLive,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLive,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLive,
  Digest extends DigestDuration | undefined,
>(
  opts: CreateNotificationJobOptions<
    Id,
    Fields,
    MembersErrors,
    MembersDependencies,
    Errors,
    Dependencies,
    CreateFirstErrors,
    CreateFirstDependencies,
    CreateDigestedErrors,
    CreateDigestedDependencies,
    ExtractGroupIdErrors,
    ExtractGroupIdDependencies,
    ExtractIdErrors,
    ExtractIdDependencies,
    Digest
  >,
) => {
  if (opts.digest !== undefined) {
    return createDigestedNotification<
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
      ExtractIdDependencies
    >(
      opts as CreateDigestedNotificationJobOptions<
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
        ExtractIdDependencies
      >,
    );
  }

  return createUndigestedNotification<
    Id,
    Fields,
    MembersErrors,
    MembersDependencies,
    Errors,
    Dependencies
  >(opts);
};
