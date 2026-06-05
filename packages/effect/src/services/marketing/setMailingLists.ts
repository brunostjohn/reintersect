import type { Loops } from "@/services/loops";
import type {
  MailingListId,
  MailingListsToSet,
  SetMailingListsOptions,
} from "@/services/marketing/types";
import { Effect } from "effect";
import { MAILING_LISTS_TO_ID } from "@/services/marketing/constants";

export const resolveMailingLists = (lists?: MailingListsToSet) =>
  Object.fromEntries(
    Object.entries(lists ?? {}).map(([key, value]) => [
      MAILING_LISTS_TO_ID[key as MailingListId],
      value,
    ]),
  );

export const setMailingLists = Effect.fn("MarketingService.setMailingLists")(function* (
  { lists, ...rest }: SetMailingListsOptions,
  loops: Loops,
) {
  const userId = "user" in rest ? rest.user.id : rest.userId;
  const email = "user" in rest ? rest.user.email : undefined;

  const mailingLists = resolveMailingLists(lists);

  yield* loops.updateContact({
    userId,
    email,
    mailingLists,
  });
});
