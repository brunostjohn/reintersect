<script lang="ts">
  import type { DemoProps } from "./types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import Icon from "$lib/components/Icon.svelte";
  import { MAYA, PEOPLE } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import "./sidebar.css";

  const { state, onAction }: DemoProps = $props();
</script>

<aside class="demo-sidebar" aria-label="Workspace navigation">
  <div class="demo-sidebar-header">
    <div class="demo-workspace-switch" aria-hidden="true">
      <span class="demo-workspace-avatar"
        ><enhanced:img
          src="$lib/assets/demo/fathom-logo.png?w=24;48;72"
          sizes="24px"
          alt=""
        /></span
      >
      <span>Fathom</span>
      <Icon id="chevrons-up-down" size={16} />
    </div>
    <div class="demo-sidebar-create">
      <button type="button" data-demo="new-conversation" onclick={() => onAction("compose")}>
        New Conversation <span>⇧ N</span>
      </button>
      <span class="demo-sidebar-search" aria-hidden="true"><Icon id="search" size={16} /></span>
    </div>
  </div>
  <div class="demo-sidebar-content">
    <div class="demo-sidebar-group" aria-hidden="true">
      <div class="demo-sidebar-row"><Icon id="house" size={16} /><span>Home</span></div>
      <div class="demo-sidebar-row"><Icon id="settings" size={16} /><span>Settings</span></div>
    </div>
    <div class="demo-sidebar-group">
      <div class="demo-sidebar-label"><span>Circles</span><Icon id="chevron-down" size={14} /></div>
      <div class="demo-sidebar-menu">
        <div class="demo-sidebar-row" aria-hidden="true">
          <span class="demo-circle-emoji">💬</span><span>General</span>
        </div>
        <button
          type="button"
          class="demo-sidebar-row"
          class:demo-sidebar-active={state.view !== "source" && state.view !== "agent"}
          onclick={() => onAction("return")}
        >
          <span class="demo-circle-emoji">💜</span><span>Product</span>
        </button>
        <div class="demo-sidebar-row" aria-hidden="true">
          <span class="demo-circle-emoji">🎨</span><span>Design</span>
        </div>
        <button
          type="button"
          class="demo-sidebar-row"
          class:demo-sidebar-active={state.view === "source"}
          onclick={() => onAction("source")}
        >
          <span class="demo-circle-emoji">🧑‍💻</span><span>Engineering</span>
        </button>
        <span class="demo-sidebar-row demo-sidebar-new" aria-hidden="true"
          ><Icon id="plus" size={16} /><span>Create new circle</span></span
        >
      </div>
    </div>
    <div class="demo-sidebar-group">
      <div class="demo-sidebar-label"><span>Agents</span><Icon id="chevron-down" size={14} /></div>
      <button
        type="button"
        class="demo-sidebar-row demo-sidebar-new"
        onclick={() => onAction("execute")}
      >
        <Icon id="plus" size={16} /><span>New Agent</span>
      </button>
      <button
        type="button"
        class="demo-sidebar-row"
        class:demo-sidebar-active={state.view === "agent"}
        onclick={() => onAction("open-agent")}
      >
        <span class="demo-sidebar-agent-avatar"
          ><BlobatarAvatar id="example-checklist-run" class="size-5" /></span
        ><span>Checklist cut</span>
      </button>
    </div>
    <div class="demo-sidebar-group" aria-hidden="true">
      <div class="demo-sidebar-label"><span>People</span><Icon id="chevron-down" size={14} /></div>
      <div class="demo-sidebar-menu">
        {#each PEOPLE as person (person.id)}
          <div class="demo-sidebar-row">
            <PersonAvatar {person} class="size-5 shrink-0" />
            <span>{person.name}</span>
          </div>
        {/each}
      </div>
    </div>
  </div>
  <div class="demo-sidebar-footer" aria-hidden="true">
    <PersonAvatar person={MAYA} class="size-8 shrink-0" />
    <div><span>{MAYA.name}</span><small>Product</small></div>
  </div>
</aside>
