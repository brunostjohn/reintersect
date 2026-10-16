import type { BlockPresentation } from "#app/blockTypes";
import type { TicketLabels } from "./ticketParts";
import { defineAction } from "#app/action";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  closeTicket,
  moveTicket,
  TICKET_INITIAL_STATE,
  TICKET_LABELS,
  TicketMoveSchema,
  TicketPropsSchema,
  TicketStateSchema,
  TicketView,
} from "./ticketParts";

export * from "./ticketParts";

export interface TicketOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<TicketLabels>;
}

export const ticket = <const Type extends string>(options: TicketOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...TICKET_LABELS, ...overrides };
  const state = decodingSchema(TicketStateSchema);

  const move = defineAction(
    "move",
    { args: decodingSchema(TicketMoveSchema), state, description: "Change the ticket status" },
    ({ args }) => moveTicket(args.status),
  );
  const close = defineAction(
    "close",
    { state, destructive: true, description: "Close the ticket" },
    () => closeTicket(),
  );

  return defineBlock({
    title: "Ticket",
    icon: "ticket",
    insertable: true,
    ...presentation,
    type,
    props: decodingSchema(TicketPropsSchema),
    state,
    initialState: TICKET_INITIAL_STATE,
    actions: { move, close },
  }).render((props, context) => (
    <TicketView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
