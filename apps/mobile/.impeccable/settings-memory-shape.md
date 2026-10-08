# Agent memory settings shape

The personal Memory route shows two separate cards, Personal and Workspace, because ordinary members can read the shared workspace summary. The workspace admin Memory route uses the same Workspace card and adds the organization coding overview. Each card owns its own loading, failed, empty, and populated state so a working card stays visible when another source fails. A retry refreshes only its source; cached summaries remain readable during a transient query error.

The personal coding section follows the two summaries. It shows repository, client, branch, and recent activity for each session; an empty section offers the existing MCP setup route. The workspace coding section shows contributor/repository totals and bounded repository rows with a Show more control. Hide that section when the RPC reports `enabled: false`. Rows are informational, not false navigation affordances. All actions use a 44-point target, labels come from the copy catalog, and dates use the shared native timestamp.

Keep the existing analytics capture at the first resolved personal or workspace profile boundary. The added read-only summary and corrected state presentation do not create another committed outcome or a duplicate event.
