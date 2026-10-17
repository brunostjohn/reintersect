import type { ConversationsFilters } from "@/components/circleChat/views/conversations/conversationsFilters";
import type { TableSort } from "./tableSort";
import { Option } from "effect";
import { conversationsQueryArgs } from "@/components/circleChat/views/conversations/conversationsFilters";
import { tableServerOrder } from "./tableSort";

interface TableListArgsOptions {
  readonly teamId: string;
  readonly filters: ConversationsFilters;
  readonly sort: TableSort;
}

export const tableListArgs = ({ teamId, filters, sort }: TableListArgsOptions) => {
  const serverOrder = Option.getOrUndefined(tableServerOrder(sort));

  return {
    ...conversationsQueryArgs({ teamId, filters: { ...filters, tab: "all" }, since: 0 }),
    ...serverOrder?.sortArgs,
    dir: serverOrder?.listDir ?? ("backward" as const),
  };
};
