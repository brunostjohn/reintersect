-- Rename the connector meta-tool message parts stored on assistant messages.
UPDATE "MemberAgentConversationAssistantMessage"
SET "message" = replace(
      replace(
        replace(
          replace(
            replace(
              replace(
                replace(
                  "message"::text,
                  '"tool-COMPOSIO_SEARCH_TOOLS"', '"tool-SearchConnectorTools"'
                ),
                '"tool-COMPOSIO_MULTI_EXECUTE_TOOL"', '"tool-ExecuteConnectorTools"'
              ),
              '"tool-COMPOSIO_GET_TOOL_SCHEMAS"', '"tool-GetConnectorToolSchemas"'
            ),
            '"tool-COMPOSIO_REMOTE_WORKBENCH"', '"tool-ConnectorWorkbench"'
          ),
          '"tool-COMPOSIO_REMOTE_BASH_TOOL"', '"tool-ConnectorWorkbenchShell"'
        ),
        '"tool-COMPOSIO_MANAGE_CONNECTIONS"', '"tool-ManageConnections"'
      ),
      '"tool-COMPOSIO_WAIT_FOR_CONNECTIONS"', '"tool-WaitForConnections"'
    )::jsonb
WHERE "message"::text LIKE '%"tool-COMPOSIO_%';
