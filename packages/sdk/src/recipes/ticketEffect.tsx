import type { BlockPresentation } from "#app/blockTypes";
import type { TicketLabels } from "./ticketParts";
import { Effect } from "effect";
import { defineAction } from "#effect/action";
import { defineBlock } from "#effect/block";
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

export interface EffectTicketOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<TicketLabels>;
}

export const ticket = <const Type extends string>(options: EffectTicketOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...TICKET_LABELS, ...overrides };
  const state = TicketStateSchema;

  const move = defineAction(
    "move",
    { args: TicketMoveSchema, state, description: "Change the ticket status" },
    ({ args }) => Effect.succeed(moveTicket(args.status)),
  );
  const close = defineAction(
    "close",
    { state, destructive: true, description: "Close the ticket" },
    () => Effect.succeed(closeTicket()),
  );

  return defineBlock({
    title: "Ticket",
    icon: "ticket",
    insertable: true,
    ...presentation,
    type,
    props: TicketPropsSchema,
    state,
    initialState: TICKET_INITIAL_STATE,
    actions: { move, close },
  }).render((props, context) => (
    <TicketView props={props} state={context.state} actions={context.actions} labels={labels} />
  ));
};
