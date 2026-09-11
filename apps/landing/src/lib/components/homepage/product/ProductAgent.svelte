<script lang="ts">
  import type { DemoProps } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import { AGENT_OPENING, AGENT_RESPONSE, AGENT_RESULT } from "./agent-fixtures";
  import { entranceRise } from "./entrance";
  import { LEO, SAM, TITLE } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ProductAgentComposer from "./ProductAgentComposer.svelte";
  import ProductAgentReaction from "./ProductAgentReaction.svelte";
  import ProductPane from "./ProductPane.svelte";
  import ProductStreamingText from "./ProductStreamingText.svelte";
  import "./agent.css";
  import "./coding.css";

  const { state: demoState, onAction, compact = false, active = false }: DemoProps = $props();

  const CHAIN_CONNECTOR_PX = 12;

  const isActivityShimmering = (
    reveal: keyof typeof demoState.agentReveals,
    nextReveal?: keyof typeof demoState.agentReveals,
  ) =>
    demoState.agentPhase !== "complete" &&
    demoState.agentReveals[reveal] > 0 &&
    (nextReveal === undefined || demoState.agentReveals[nextReveal] === 0);
</script>

<section
  class:demo-agent-compact={compact}
  class="demo-agent-thread"
  style:--demo-time={`${demoState.elapsedMs}ms`}
  aria-label="Agent conversation"
>
  <div class="demo-agent-scroll-pane">
    <ProductPane state={demoState} {compact} {active}>
      <div class="demo-agent-document">
        <button
          type="button"
          class="demo-started-chip"
          data-demo="origin"
          onclick={() => onAction("return")}
        >
          <Icon id="corner-up-left" aria-hidden="true" /><span>Started from</span
          ><span class="demo-started-title">{TITLE}</span>
        </button>
        <div class="demo-agent-transcript">
          <div data-demo="agent-work">
            <div
              data-demo="agent-opening"
              class="demo-agent-assistant"
              style:display={demoState.agentReveals.assistant === 0 ? "none" : undefined}
              style:opacity={demoState.agentReveals.assistant}
              style:transform={entranceRise(demoState.agentReveals.assistant)}
            >
              <p>
                <ProductStreamingText
                  text={AGENT_OPENING}
                  elapsedMs={demoState.agentTokenElapsed.opening}
                />
              </p>
              <div
                class="demo-agent-insert"
                style:grid-template-rows={`${demoState.agentReveals.openingChain}fr`}
              >
                <div
                  class="demo-coding-chain"
                  data-demo="agent-activity"
                  style:display={demoState.agentReveals.openingChain === 0 ? "none" : undefined}
                  style:opacity={demoState.agentReveals.openingChain}
                  style:transform={entranceRise(demoState.agentReveals.openingChain)}
                >
                  <button type="button" class="demo-coding-summary">
                    <span
                      class:shimmer={demoState.agentPhase !== "complete" && demoState.agentReveals.read === 0}
                      >{demoState.agentReveals.leo === 0 ? "Working…" : "Worked for 8s"}</span
                    >
                    <Icon id="chevron-down" size={16} />
                  </button>
                  <div
                    class="demo-agent-insert"
                    style:grid-template-rows={`${demoState.agentReveals.read}fr`}
                  >
                    <div
                      class="demo-coding-step"
                      class:has-next={demoState.agentReveals.repository > 0}
                      style:display={demoState.agentReveals.read === 0 ? "none" : undefined}
                      style:padding-bottom={`${CHAIN_CONNECTOR_PX * demoState.agentReveals.repository}px`}
                      style:opacity={demoState.agentReveals.read}
                      style:transform={entranceRise(demoState.agentReveals.read)}
                    >
                      <Icon id="book-open" size={16} />
                      <span class="demo-coding-line">
                        <span
                          class="demo-coding-label"
                          class:shimmer={isActivityShimmering("read", "repository")}
                          >Read the conversation and its Decision.</span
                        >
                      </span>
                    </div>
                  </div>
                  <div
                    class="demo-agent-insert"
                    style:grid-template-rows={`${demoState.agentReveals.repository}fr`}
                  >
                    <div
                      class="demo-coding-step"
                      class:has-next={demoState.agentReveals.file > 0}
                      style:display={demoState.agentReveals.repository === 0 ? "none" : undefined}
                      style:padding-bottom={`${CHAIN_CONNECTOR_PX * demoState.agentReveals.file}px`}
                      style:opacity={demoState.agentReveals.repository}
                      style:transform={entranceRise(demoState.agentReveals.repository)}
                    >
                      <Icon id="folder-open" size={16} />
                      <span class="demo-coding-line">
                        <span
                          class="demo-coding-label"
                          class:shimmer={isActivityShimmering("repository", "file")}
                          >Opened <code>fathom/app</code>.</span
                        >
                      </span>
                    </div>
                  </div>
                  <div
                    class="demo-agent-insert"
                    style:grid-template-rows={`${demoState.agentReveals.file}fr`}
                  >
                    <div
                      class="demo-coding-step"
                      style:display={demoState.agentReveals.file === 0 ? "none" : undefined}
                      style:opacity={demoState.agentReveals.file}
                      style:transform={entranceRise(demoState.agentReveals.file)}
                    >
                      <Icon id="file-code" size={16} />
                      <span class="demo-coding-line">
                        <span
                          class="demo-coding-label"
                          class:shimmer={isActivityShimmering("file", "leo")}
                          >Read <code>onboarding/checklist.ts</code>.</span
                        >
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div
            class="demo-agent-human"
            data-demo="agent-leo"
            style:display={demoState.agentReveals.leo === 0 ? "none" : undefined}
            style:opacity={demoState.agentReveals.leo}
            style:transform={entranceRise(demoState.agentReveals.leo)}
          >
            <span class="demo-agent-author">{LEO.name}</span>
            <div class="demo-agent-human-row">
              <p>
                Keep the order connect, board, invite. People make a board before they invite
                anyone.
              </p>
              <PersonAvatar person={LEO} class="size-6 shrink-0" />
            </div>
            <ProductAgentReaction emoji="🥳" reveal={demoState.agentReveals.reaction} />
          </div>
          <div
            class="demo-agent-human"
            data-demo="agent-sam"
            style:display={demoState.agentReveals.sam === 0 ? "none" : undefined}
            style:opacity={demoState.agentReveals.sam}
            style:transform={entranceRise(demoState.agentReveals.sam)}
          >
            <span class="demo-agent-author">{SAM.name}</span>
            <div class="demo-agent-human-row">
              <p>
                The checklist test asserts seven items, update the fixture instead of deleting it.
              </p>
              <PersonAvatar person={SAM} class="size-6 shrink-0" />
            </div>
          </div>
          <div
            data-demo="agent-response"
            class="demo-agent-assistant"
            style:display={demoState.agentReveals.response === 0 ? "none" : undefined}
            style:opacity={demoState.agentReveals.response}
            style:transform={entranceRise(demoState.agentReveals.response)}
          >
            <p>
              <ProductStreamingText
                text={AGENT_RESPONSE}
                elapsedMs={demoState.agentTokenElapsed.response}
              />
            </p>
            <div
              class="demo-agent-insert"
              style:grid-template-rows={`${demoState.agentReveals.responseChain}fr`}
            >
              <div
                class="demo-coding-chain"
                data-demo="agent-activity-edit"
                style:display={demoState.agentReveals.responseChain === 0 ? "none" : undefined}
                style:opacity={demoState.agentReveals.responseChain}
                style:transform={entranceRise(demoState.agentReveals.responseChain)}
              >
                <button type="button" class="demo-coding-summary">
                  <span
                    class:shimmer={demoState.agentPhase !== "complete" && demoState.agentReveals.edit === 0}
                    >{demoState.agentPhase === "complete" ? "Worked for 37s" : "Working…"}</span
                  >
                  <Icon id="chevron-down" size={16} />
                </button>
                <div
                  class="demo-agent-insert"
                  style:grid-template-rows={`${demoState.agentReveals.edit}fr`}
                >
                  <div
                    class="demo-coding-step"
                    class:has-next={demoState.agentReveals.testFile > 0}
                    data-demo="agent-edit"
                    style:display={demoState.agentReveals.edit === 0 ? "none" : undefined}
                    style:padding-bottom={`${CHAIN_CONNECTOR_PX * demoState.agentReveals.testFile}px`}
                    style:opacity={demoState.agentReveals.edit}
                    style:transform={entranceRise(demoState.agentReveals.edit)}
                  >
                    <Icon id="file-code" size={16} />
                    <span class="demo-coding-line">
                      <span
                        class="demo-coding-label"
                        class:shimmer={isActivityShimmering("edit", "testFile")}
                        >Edited <code>onboarding/checklist.ts</code>.</span
                      >
                      <span class="demo-code-add">+9</span>
                      <span class="demo-code-remove">−41</span>
                    </span>
                  </div>
                </div>
                <div
                  class="demo-agent-insert"
                  style:grid-template-rows={`${demoState.agentReveals.testFile}fr`}
                >
                  <div
                    class="demo-coding-step"
                    class:has-next={demoState.agentReveals.command > 0}
                    data-demo="agent-test"
                    style:display={demoState.agentReveals.testFile === 0 ? "none" : undefined}
                    style:padding-bottom={`${CHAIN_CONNECTOR_PX * demoState.agentReveals.command}px`}
                    style:opacity={demoState.agentReveals.testFile}
                    style:transform={entranceRise(demoState.agentReveals.testFile)}
                  >
                    <Icon id="file-code" size={16} />
                    <span class="demo-coding-line">
                      <span
                        class="demo-coding-label"
                        class:shimmer={isActivityShimmering("testFile", "command")}
                        >Edited <code>checklist.test.ts</code>.</span
                      >
                      <span class="demo-code-add">+12</span>
                      <span class="demo-code-remove">−20</span>
                    </span>
                  </div>
                </div>
                <div
                  class="demo-agent-insert"
                  style:grid-template-rows={`${demoState.agentReveals.command}fr`}
                >
                  <div
                    class="demo-coding-step demo-coding-command"
                    data-demo="agent-command"
                    style:display={demoState.agentReveals.command === 0 ? "none" : undefined}
                    style:opacity={demoState.agentReveals.command}
                    style:transform={entranceRise(demoState.agentReveals.command)}
                  >
                    <button type="button" class="demo-coding-command-row">
                      <Icon id="square-terminal" size={16} />
                      <span class="demo-coding-line">
                        <span
                          class="demo-coding-label"
                          class:shimmer={isActivityShimmering("command", "terminal")}
                          >Ran <code>pnpm analytics:export checklist</code> in 2.1s.</span
                        >
                      </span>
                    </button>
                    <div
                      class="demo-agent-insert"
                      style:grid-template-rows={`${demoState.agentReveals.terminal}fr`}
                    >
                      <div class="demo-agent-insert-content">
                        <div
                          class="demo-coding-terminal"
                          data-demo="agent-terminal"
                          style:display={demoState.agentReveals.terminal === 0 ? "none" : undefined}
                          style:opacity={demoState.agentReveals.terminal}
                          style:transform={entranceRise(demoState.agentReveals.terminal)}
                        >
                          <div class="demo-coding-terminal-heading">
                            <span>/reintersect/sandbox/fathom-app</span><span>2.1s</span>
                          </div>
                          <code>$ pnpm analytics:export checklist</code>
                          <pre>step,completion
connect-source,0.91
invite-team,0.68</pre>
                          <div class="demo-coding-terminal-footer">
                            <button type="button" class="demo-coding-terminal-download">
                              <Icon id="download" size={12} aria-hidden="true" />Download
                            </button>
                            <span class="demo-coding-terminal-status">
                              <Icon id="check" size={12} aria-hidden="true" />Succeeded
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <p
              class="demo-agent-result"
              data-demo="agent-result"
              style:display={demoState.agentReveals.result === 0 ? "none" : undefined}
              style:opacity={demoState.agentReveals.result}
              style:transform={entranceRise(demoState.agentReveals.result)}
            >
              <ProductStreamingText
                text={AGENT_RESULT}
                elapsedMs={demoState.agentTokenElapsed.result}
              />
            </p>
            <div
              class="demo-agent-insert"
              style:grid-template-rows={`${demoState.agentReveals.download}fr`}
            >
              <div class="demo-agent-insert-content">
                <div
                  class="demo-file-download"
                  data-demo="agent-download"
                  style:display={demoState.agentReveals.download === 0 ? "none" : undefined}
                  style:opacity={demoState.agentReveals.download}
                  style:transform={entranceRise(demoState.agentReveals.download)}
                >
                  <span class="demo-file-download-icon">
                    <Icon id="file" size={20} aria-hidden="true" />
                  </span>
                  <div class="demo-file-download-body">
                    <p class="demo-file-download-label">Checklist completion</p>
                    <p class="demo-file-download-meta">checklist-completion.csv · 4 KB</p>
                  </div>
                  <button type="button" class="demo-file-download-action">
                    <Icon id="download" size={16} aria-hidden="true" />Download
                  </button>
                </div>
              </div>
            </div>
            <div
              class="demo-agent-insert"
              style:grid-template-rows={`${demoState.agentReveals.pullRequest}fr`}
            >
              <div class="demo-agent-insert-content">
                <button
                  type="button"
                  class="demo-pull-request"
                  data-demo="pull-request"
                  style:display={demoState.agentReveals.pullRequest === 0 ? "none" : undefined}
                  style:opacity={demoState.agentReveals.pullRequest}
                  style:transform={entranceRise(demoState.agentReveals.pullRequest)}
                >
                  <span class="demo-pull-request-heading"
                    ><strong>Cut the checklist to three steps</strong
                    ><span class="demo-pull-request-state">Draft</span>
                    <Icon id="arrow-up-right" size={14} /></span
                  >
                  <span class="demo-pull-request-meta"
                    ><Icon id="git-pull-request" size={12} /><span>fathom/app #212</span
                    ><span>·</span><span>codex/checklist-three-steps</span></span
                  >
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ProductPane>
  </div>
  <ProductAgentComposer state={demoState} />
</section>
