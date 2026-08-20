import { Context } from "effect";

export class CurrentUser extends Context.Tag("CurrentUser")<
  CurrentUser,
  {
    userId: string;
    memberId: string;
    orgId: string;
  }
>() {}
