import type { AmbientLabel, AmbientWindow } from "#evals/structuring/ambient/types";

export interface WindowFields {
  readonly id: string;
  readonly conversation: string;
  readonly through: string;
  readonly fresh?: number;
  readonly instructions?: ReadonlyArray<string>;
  readonly labels: ReadonlyArray<AmbientLabel>;
  readonly note: string;
}

interface WindowOfOptions {
  readonly scriptId: string;
  readonly look: boolean;
  readonly fields: WindowFields;
}

const windowOf = ({ scriptId, look, fields }: WindowOfOptions): AmbientWindow => ({
  id: fields.id,
  scriptId,
  conversation: fields.conversation,
  through: fields.through,
  fresh: fields.fresh ?? 1,
  instructions: fields.instructions ?? [],
  labels: fields.labels,
  look,
  note: fields.note,
});

export const windowsFor = (scriptId: string) => ({
  looks: (fields: WindowFields) => windowOf({ scriptId, look: true, fields }),
  stays: (fields: WindowFields) => windowOf({ scriptId, look: false, fields }),
});
