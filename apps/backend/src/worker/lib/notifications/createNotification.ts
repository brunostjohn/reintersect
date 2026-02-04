import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { Schema } from "effect";
import {
  CreateDigestedNotificationJobOptions,
  CreateNotificationJobOptions,
  DigestOptions,
} from "./types";
import { createUndigestedNotification } from "./createUndigestedNotification";
import { createDigestedNotification } from "./createDigestedNotification";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { Channel, Sink, Stream, Effect } from "effect";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { NodeInspectSymbol } from "effect/Inspectable";

export const createNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  Digest extends DigestOptions | undefined = undefined,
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
  if (opts.digest) {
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
      ExtractIdDependencies,
      NonNullable<Digest>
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
        ExtractIdDependencies,
        NonNullable<Digest>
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
