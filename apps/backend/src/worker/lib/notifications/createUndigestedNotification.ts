import { Schema } from "effect";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { CreateUndigestedNotificationJobOptions } from "./types";

export const createUndigestedNotification = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized,
>({
  id,
  payload,
  membersToNotify,
  create,
}: CreateUndigestedNotificationJobOptions<
  Id,
  Fields,
  MembersErrors,
  MembersDependencies,
  Errors,
  Dependencies
>) => ({ id, payload }) as const;
