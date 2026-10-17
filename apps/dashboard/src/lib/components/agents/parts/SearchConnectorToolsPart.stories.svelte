<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessStoryFrame from "$lib/components/agents/harness/HarnessStoryFrame.svelte";
  import { STORY_DEPLOYS_CONNECTOR } from "./connectorItemFixtures";
  import SearchConnectorToolsStoryHost from "./SearchConnectorToolsStoryHost.svelte";
  import {
    STORY_APP_NAME_OUTPUT,
    STORY_APP_NAME_QUERIES,
    STORY_SEARCH_NOTHING_OUTPUT,
    STORY_SEARCH_OLD_OUTPUT,
    STORY_SEARCH_OUTPUT,
    STORY_SEARCH_WORKSPACE_OUTPUT,
    STORY_SENTENCE_START_OUTPUT,
    STORY_SENTENCE_START_QUERIES,
    storySearchPart,
  } from "./searchConnectorToolsFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Connector search",
    parameters: { layout: "fullscreen" },
  });

  const SEARCHING = storySearchPart({ toolCallId: "search-running", state: "input-available" });

  const FAILED = storySearchPart({ toolCallId: "search-failed", state: "output-error" });

  const OLD = storySearchPart({ toolCallId: "search-old", output: STORY_SEARCH_OLD_OUTPUT });

  const FOUND = storySearchPart({ toolCallId: "search-found", output: STORY_SEARCH_OUTPUT });

  const NOTHING = storySearchPart({
    toolCallId: "search-nothing",
    output: STORY_SEARCH_NOTHING_OUTPUT,
  });

  const WORKSPACE = storySearchPart({
    toolCallId: "search-workspace",
    output: STORY_SEARCH_WORKSPACE_OUTPUT,
  });

  const SENTENCE_START = storySearchPart({
    toolCallId: "search-sentence-start",
    queries: STORY_SENTENCE_START_QUERIES,
    output: STORY_SENTENCE_START_OUTPUT,
  });

  const APP_NAME = storySearchPart({
    toolCallId: "search-app-name",
    queries: STORY_APP_NAME_QUERIES,
    output: STORY_APP_NAME_OUTPUT,
  });

  const CALENDAR_CONNECTED = [{ toolkitSlug: "googlecalendar", status: "ACTIVE" as const }];
</script>

<Story name="Old search part">
  <HarnessStoryFrame
    title="Old search part"
    note="A search stored before results named connections and suggestions. It keeps its single line and doesn't open."
  >
    <SearchConnectorToolsStoryHost part={OLD} />
  </HarnessStoryFrame>
</Story>

<Story name="Searching">
  <HarnessStoryFrame title="Searching" note="The search is still running, so the line shimmers.">
    <SearchConnectorToolsStoryHost part={SEARCHING} shimmer />
  </HarnessStoryFrame>
</Story>

<Story name="Search failed">
  <HarnessStoryFrame title="Search failed" note="The search itself failed. Nothing opens.">
    <SearchConnectorToolsStoryHost part={FAILED} />
  </HarnessStoryFrame>
</Story>

<Story name="One use case, sentence start">
  <HarnessStoryFrame
    title="One use case, sentence start"
    note="The model wrote its use case as a sentence of its own, starting with a capital. The line lowers that first letter so the use case reads as part of the sentence."
  >
    <SearchConnectorToolsStoryHost part={SENTENCE_START} />
  </HarnessStoryFrame>
</Story>

<Story name="One use case, app name">
  <HarnessStoryFrame
    title="One use case, app name"
    note="The use case starts with Linear, an app the search found, so its capital stays. Acronyms and names like GitHub keep theirs too."
  >
    <SearchConnectorToolsStoryHost part={APP_NAME} />
  </HarnessStoryFrame>
</Story>

<Story name="Found, collapsed">
  <HarnessStoryFrame
    title="Found, collapsed"
    note="The search found tools and named what's missing. Apps it could use but that aren't connected, and connections that need reconnecting, stay visible under the line with their action."
  >
    <SearchConnectorToolsStoryHost part={FOUND} />
  </HarnessStoryFrame>
</Story>

<Story name="Found, opened">
  <HarnessStoryFrame
    title="Found, opened"
    note="Opening the line lists each use case with the apps that can do it. A use case nothing connected can do says so."
  >
    <SearchConnectorToolsStoryHost part={FOUND} opened />
  </HarnessStoryFrame>
</Story>

<Story name="Suggestion already connected">
  <HarnessStoryFrame
    title="Suggestion already connected"
    note="The member connected Google Calendar after the search, so that suggestion reads as connected instead of offering the button again."
  >
    <SearchConnectorToolsStoryHost part={FOUND} connections={CALENDAR_CONNECTED} />
  </HarnessStoryFrame>
</Story>

<Story name="MCP suggestion connected">
  <HarnessStoryFrame
    title="MCP suggestion connected"
    note="Acme Deploys is a workspace MCP connector, so its Connect goes through the MCP sign-in. Here the member already connected it."
  >
    <SearchConnectorToolsStoryHost
      part={FOUND}
      connectedConnectorIds={[STORY_DEPLOYS_CONNECTOR.connectorId]}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Nothing found">
  <HarnessStoryFrame
    title="Nothing found"
    note="Nothing connected fits and there is nothing to suggest, so only the opened list explains it."
  >
    <SearchConnectorToolsStoryHost part={NOTHING} opened />
  </HarnessStoryFrame>
</Story>

<Story name="Workspace connection, member">
  <HarnessStoryFrame
    title="Workspace connection, member"
    note="A workspace connection needs reconnecting and the viewer isn't an admin, so the row says who can fix it instead of offering a button."
  >
    <SearchConnectorToolsStoryHost part={WORKSPACE} />
  </HarnessStoryFrame>
</Story>

<Story name="Workspace connection, admin">
  <HarnessStoryFrame
    title="Workspace connection, admin"
    note="The same workspace connection seen by an admin, who can reconnect it from here."
  >
    <SearchConnectorToolsStoryHost part={WORKSPACE} viewerRole="admin" />
  </HarnessStoryFrame>
</Story>
