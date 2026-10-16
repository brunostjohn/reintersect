/** @jsxImportSource react */
import type { Atom } from "@effect-atom/atom-react";
import type { DeliveryView, DevApp, RelayState, Tone } from "#cli/ui/types";
import { useAtomValue } from "@effect-atom/atom-react";
import { Spinner } from "@inkjs/ui";
import { Box, Static, Text } from "ink";
import { usePalette } from "#cli/ui/palette";
import { Fields, Message } from "./parts";

export interface DevNotice {
  readonly id: number;
  readonly text: string;
  readonly tone: Tone;
}

export interface DevState {
  readonly app?: DevApp;
  readonly origin?: string;
  readonly relay: RelayState;
  readonly attempt: number;
  readonly building: boolean;
  readonly deliveries: ReadonlyArray<DeliveryView & { readonly id: number }>;
  readonly notices: ReadonlyArray<DevNotice>;
}

export const DEV_DELIVERY_ROWS = 8;

const FAILED_STATUS = 400;

const relayLabel = ({ relay, attempt }: Pick<DevState, "relay" | "attempt">) =>
  relay === "reconnecting" ? `Reconnecting… (attempt ${attempt})` : "Connecting to Reintersect…";

const RelayStatus = (state: Pick<DevState, "relay" | "attempt">) => {
  const { success } = usePalette();

  return state.relay === "connected" ? (
    <Text color={success}>● Connected</Text>
  ) : (
    <Spinner label={relayLabel(state)} />
  );
};

const Deliveries = ({ deliveries }: Pick<DevState, "deliveries">) => {
  const { success, danger } = usePalette();

  return deliveries.length === 0 ? (
    <Text dimColor>No deliveries yet. Use your blocks in the playground to send some.</Text>
  ) : (
    <Box flexDirection="column">
      {deliveries.map((delivery) => (
        <Box key={delivery.id} gap={2}>
          <Box width={24}>
            <Text>{delivery.type}</Text>
          </Box>
          <Box width={4}>
            <Text color={delivery.status >= FAILED_STATUS ? danger : success}>
              {delivery.status}
            </Text>
          </Box>
          <Text dimColor>{delivery.durationMs} ms</Text>
          {delivery.failure === undefined ? null : <Text color={danger}>{delivery.failure}</Text>}
        </Box>
      ))}
    </Box>
  );
};

export const DevView = (state: DevState) => {
  const { accent } = usePalette();

  return (
    <>
      <Static items={[...state.notices]}>
        {(notice) => <Message key={notice.id} text={notice.text} tone={notice.tone} />}
      </Static>
      <Box flexDirection="column" borderStyle="round" borderColor={accent} paddingX={1} gap={1}>
        <Box gap={1}>
          <Text bold>Reintersect dev</Text>
          {state.app === undefined ? null : (
            <Text dimColor>
              {state.app.name} ({state.app.slug})
            </Text>
          )}
          {state.building ? <Spinner label="Building…" /> : null}
        </Box>
        <Fields
          fields={[
            { label: "Local", value: state.origin ?? "Miniflare" },
            { label: "Playground", value: state.app?.playgroundUrl ?? "after the first sync" },
          ]}
        />
        <RelayStatus relay={state.relay} attempt={state.attempt} />
        <Deliveries deliveries={state.deliveries} />
      </Box>
    </>
  );
};

export const DevScreen = ({ atom }: { readonly atom: Atom.Atom<DevState> }) => (
  <DevView {...useAtomValue(atom)} />
);
