/// <reference types="jest" />

import type { AccessibilityActionEvent } from "react-native";
import type { SendButtonProps } from "@/components/editor/SendButton";
import type { NativeContextMenuProps } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { render } from "@testing-library/react-native";
import { ArrowUp, ListPlus } from "lucide-react-native";
import { AgentPromptSendControl } from "./AgentPromptSendControl";

const mockRendered: { menu?: NativeContextMenuProps; button?: SendButtonProps } = {};

jest.mock("@/components/native/NativeContextMenu", () => ({
  NativeContextMenu: (props: NativeContextMenuProps) => {
    mockRendered.menu = props;
    return props.children;
  },
}));
jest.mock("@/components/editor/SendButton", () => ({
  SEND_BUTTON_SIZE: 32,
  SendButton: (props: SendButtonProps) => {
    mockRendered.button = props;
    return null;
  },
}));

interface ControlOptions {
  readonly steerByDefault: boolean;
  readonly replying?: boolean;
  readonly canSend?: boolean;
}

const renderControl = ({ steerByDefault, replying = true, canSend = true }: ControlOptions) => {
  const onSend = jest.fn();
  const onSteer = jest.fn();

  render(
    <AgentPromptSendControl
      canSend={canSend}
      sending={false}
      queued={replying}
      steerByDefault={steerByDefault}
      showStop={false}
      stopping={false}
      onSend={onSend}
      onSteer={replying ? onSteer : undefined}
      onStop={jest.fn()}
    />,
  );

  return { onSend, onSteer };
};

const menuLabels = () => mockRendered.menu?.items.map(({ label }) => label);

const alternateEvent = { nativeEvent: { actionName: "alternateSend" } } as AccessibilityActionEvent;

beforeEach(() => {
  mockRendered.menu = undefined;
  mockRendered.button = undefined;
});

it("queues on tap in a shared chat and offers steering first", () => {
  const { onSend, onSteer } = renderControl({ steerByDefault: false });

  mockRendered.button?.onPress();

  expect(onSend).toHaveBeenCalledTimes(1);
  expect(onSteer).not.toHaveBeenCalled();
  expect(mockRendered.button?.icon).toBe(ListPlus);
  expect(mockRendered.button?.label).toBe(m.mobile_agent_send_queues_a11y());
  expect(mockRendered.menu?.disabled).toBe(false);
  expect(menuLabels()).toEqual([
    m.mobile_agent_steer_current_reply(),
    m.mobile_agent_queue_for_later(),
  ]);
});

it("steers on tap in a private chat and offers queueing first", () => {
  const { onSend, onSteer } = renderControl({ steerByDefault: true });

  mockRendered.button?.onPress();

  expect(onSteer).toHaveBeenCalledTimes(1);
  expect(onSend).not.toHaveBeenCalled();
  expect(mockRendered.button?.icon).toBe(ArrowUp);
  expect(mockRendered.button?.label).toBe(m.mobile_agent_send_steers_a11y());
  expect(menuLabels()).toEqual([
    m.mobile_agent_queue_for_later(),
    m.mobile_agent_steer_current_reply(),
  ]);
});

it("runs the other choice from the menu and the VoiceOver action", () => {
  const { onSend, onSteer } = renderControl({ steerByDefault: false });

  mockRendered.menu?.items[0]?.onPress?.();
  mockRendered.button?.onAccessibilityAction?.(alternateEvent);

  expect(onSteer).toHaveBeenCalledTimes(2);
  expect(onSend).not.toHaveBeenCalled();
  expect(mockRendered.button?.accessibilityActions).toEqual([
    { name: "alternateSend", label: m.mobile_agent_steer_current_reply() },
  ]);
});

it("keeps the menu mounted but off when the agent isn't replying", () => {
  const { onSend } = renderControl({ steerByDefault: true, replying: false });

  mockRendered.button?.onPress();

  expect(onSend).toHaveBeenCalledTimes(1);
  expect(mockRendered.menu?.disabled).toBe(true);
  expect(mockRendered.button?.icon).toBe(ArrowUp);
  expect(mockRendered.button?.label).toBe(m.common_actions_send());
  expect(mockRendered.button?.accessibilityActions).toBeUndefined();
});

it("turns the menu off while there's nothing to send", () => {
  renderControl({ steerByDefault: false, canSend: false });

  expect(mockRendered.menu?.disabled).toBe(true);
  expect(mockRendered.button?.accessibilityActions).toBeUndefined();
});
