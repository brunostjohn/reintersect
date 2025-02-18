import { Context } from "./elysia";

export const guardUser = async <
  BasePath extends string,
  GuardOrg extends boolean | undefined,
  GuardUser extends boolean | undefined,
>({
  user,
}: Context<BasePath, GuardOrg, GuardUser>) => !!user;

export const guardOrg = async <
  BasePath extends string,
  GuardOrg extends boolean | undefined,
  GuardUser extends boolean | undefined,
>({
  org,
}: Context<BasePath, GuardOrg, GuardUser>) => !!org;

// export const guardPaid = async <
//   BasePath extends string,
//   GuardOrg extends boolean | undefined,
//   GuardUser extends boolean | undefined,
// >({
//   user,
// }: Context<BasePath, GuardOrg, GuardUser>) => true;
