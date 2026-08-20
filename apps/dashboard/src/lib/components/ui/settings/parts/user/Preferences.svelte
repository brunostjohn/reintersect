<script lang="ts">
  import type { AgentNoun, SendKey } from "$lib/preferences";
  import Monitor from "@lucide/svelte/icons/monitor";
  import Moon from "@lucide/svelte/icons/moon";
  import Sun from "@lucide/svelte/icons/sun";
  import { IsPhone } from "@reintersect/ui";
  import { userPrefersMode } from "mode-watcher";
  import PreferenceRow from "$lib/components/ui/settings/parts/user/PreferenceRow.svelte";
  import { cmdOrCtrl, useFeatureFlag } from "$lib/hooks";
  import { useAgentNoun, useSendKeyPreferences } from "$lib/preferences";

  const sendKeys = useSendKeyPreferences();
  const agentNoun = useAgentNoun();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const isPhone = new IsPhone();

  const SEND_KEY_OPTIONS: readonly { value: SendKey; label: string }[] = [
    { value: "enter", label: "Enter" },
    { value: "mod-enter", label: `${cmdOrCtrl} Enter` },
  ];

  const AGENT_NOUN_OPTIONS: readonly { value: AgentNoun; label: string }[] = [
    { value: "agent", label: "Agents" },
    { value: "clanker", label: "Clankers" },
    { value: "meeseeks", label: "Meeseeks" },
  ];

  const THEME_OPTIONS = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ] as const;
</script>

<div class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8 min-w-0">
    <h1 class="text-xl font-semibold tracking-[-0.02em]">Preferences</h1>
    <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">
      Your personal settings. They don't affect anyone else in the workspace.
    </p>
  </header>

  {#if !isPhone.current}
    <section class="mb-10" aria-label="Keyboard">
      <h2 class="mb-3 text-[15px] font-medium">Keyboard</h2>
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <PreferenceRow
          label="Send messages with"
          description="Shift + Enter always starts a new line"
          options={SEND_KEY_OPTIONS}
          value={sendKeys.messages}
          onChange={(sendKey) => sendKeys.set("messages", sendKey)}
        />
        <div class="border-t border-border/70"></div>
        <PreferenceRow
          label="Send replies with"
          description="Applies to replies on conversations and in threads"
          options={SEND_KEY_OPTIONS}
          value={sendKeys.replies}
          onChange={(sendKey) => sendKeys.set("replies", sendKey)}
        />
      </div>
    </section>
  {/if}

  <section aria-label="Appearance">
    <h2 class="mb-3 text-[15px] font-medium">Appearance</h2>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      <PreferenceRow
        label="Interface theme"
        description="System follows your device's appearance"
        options={THEME_OPTIONS}
        value={userPrefersMode.current}
        onChange={(mode) => {
          userPrefersMode.current = mode;
        }}
      />
      {#if agentsFlag.flagValue}
        <div class="border-t border-border/70"></div>
        <PreferenceRow
          label="Assistant terminology"
          description="What we call the things that answer you"
          options={AGENT_NOUN_OPTIONS}
          value={agentNoun.current}
          onChange={(noun) => agentNoun.set(noun)}
        />
      {/if}
    </div>
  </section>
</div>
