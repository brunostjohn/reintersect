import type { ComponentProps } from "svelte";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lastAgentKindStorageKey } from "$lib/preferences/agentModel.svelte";
import AgentPicker from "./AgentPicker.svelte";

type Provider = "AnthropicClaudeCode" | "OpenAICodex";

interface MenuProps {
  readonly selected: string;
  readonly availability: Record<string, string>;
  readonly onSelect: (kind: string) => void;
  readonly onConnect: (kind: string) => void;
  readonly showChevron?: boolean;
}

interface DialogProps {
  readonly provider?: Provider;
  readonly open: boolean;
}

const USER_ID = "agent-picker-test";

const mounted = vi.hoisted(() => ({
  menu: undefined as MenuProps | undefined,
  dialog: undefined as DialogProps | undefined,
}));
const providers = $state({
  connectedProviders: [] as Provider[],
  staleProviders: [] as Provider[],
});

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: USER_ID }),
}));
vi.mock("$lib/components/agents/hooks/useModelProviderGate.svelte", () => ({
  useModelProviderGate: () => providers,
}));
vi.mock("./AgentMenu.svelte", () => ({
  default: (_anchor: unknown, props: MenuProps) => {
    mounted.menu = props;
  },
}));
vi.mock("$lib/components/ui/settings/parts/agents/connect", () => ({
  ConnectProviderDialog: (_anchor: unknown, props: DialogProps) => {
    mounted.dialog = props;
  },
}));

const remember = (kind: string) =>
  localStorage.setItem(lastAgentKindStorageKey(USER_ID), JSON.stringify(kind));

const rememberedKind = () =>
  JSON.parse(localStorage.getItem(lastAgentKindStorageKey(USER_ID)) ?? "null");

const renderPicker = (props: Partial<ComponentProps<typeof AgentPicker>> = {}) => {
  const onChange = vi.fn();
  const view = render(AgentPicker, { selected: "reintersect", onChange, ...props });

  return { onChange: props.onChange ?? onChange, view };
};

beforeEach(() => {
  localStorage.clear();
  mounted.menu = undefined;
  mounted.dialog = undefined;
  providers.connectedProviders = [];
  providers.staleProviders = [];
});

afterEach(cleanup);

describe("AgentPicker", () => {
  it("falls back to Reintersect when the remembered agent's provider is not connected", async () => {
    remember("claudeCode");
    const { onChange } = renderPicker();
    await tick();

    expect(onChange).toHaveBeenLastCalledWith("reintersect");
    expect(mounted.menu?.availability).toEqual({
      reintersect: "ready",
      claudeCode: "connect",
      codex: "connect",
    });
    expect(mounted.menu?.showChevron).toBe(false);
  });

  it("passes the chevron option through to the agent menu", async () => {
    renderPicker({ showChevron: true });
    await tick();

    expect(mounted.menu?.showChevron).toBe(true);
  });

  it("restores a remembered agent whose provider is ready", async () => {
    remember("claudeCode");
    providers.connectedProviders = ["AnthropicClaudeCode"];
    const { onChange } = renderPicker();
    await tick();

    expect(onChange).toHaveBeenLastCalledWith("claudeCode");
  });

  it("offers a reconnect and falls back when the remembered provider is stale", async () => {
    remember("codex");
    providers.connectedProviders = ["AnthropicClaudeCode", "OpenAICodex"];
    providers.staleProviders = ["OpenAICodex"];
    const { onChange } = renderPicker();
    await tick();

    expect(mounted.menu?.availability.codex).toBe("reconnect");
    expect(mounted.menu?.availability.claudeCode).toBe("ready");
    expect(onChange).toHaveBeenLastCalledWith("reintersect");
  });

  it("remembers the agent the member picks", async () => {
    providers.connectedProviders = ["OpenAICodex"];
    const { onChange } = renderPicker();
    await tick();

    mounted.menu?.onSelect("codex");

    expect(onChange).toHaveBeenLastCalledWith("codex");
    expect(rememberedKind()).toBe("codex");
  });

  it("opens the connection flow for the agent's provider and picks it once connected", async () => {
    const { onChange } = renderPicker();
    await tick();

    mounted.menu?.onConnect("codex");
    await tick();

    expect(mounted.dialog).toMatchObject({ provider: "OpenAICodex", open: true });
    expect(onChange).toHaveBeenLastCalledWith("reintersect");

    providers.connectedProviders = ["OpenAICodex"];
    await tick();

    expect(onChange).toHaveBeenLastCalledWith("codex");
    expect(rememberedKind()).toBe("codex");
  });

  it("does not pick an agent after the member abandons its connection for another one", async () => {
    const { onChange } = renderPicker();
    await tick();

    mounted.menu?.onConnect("codex");
    mounted.menu?.onSelect("reintersect");
    providers.connectedProviders = ["OpenAICodex"];
    await tick();

    expect(onChange).toHaveBeenLastCalledWith("reintersect");
    expect(rememberedKind()).toBe("reintersect");
  });

  it("applies the remembered agent again to a replacement session", async () => {
    remember("claudeCode");
    providers.connectedProviders = ["AnthropicClaudeCode"];
    const { view } = renderPicker();
    await tick();

    const nextSession = vi.fn();
    await view.rerender({ selected: "reintersect", onChange: nextSession });

    expect(nextSession).toHaveBeenLastCalledWith("claudeCode");
  });
});
