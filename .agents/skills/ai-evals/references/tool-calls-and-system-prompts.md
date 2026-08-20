# Tool Calls And System Prompts

Evaluate traces and behavior boundaries, not only the final answer.

## Tool calls and agents

Measure each dimension separately:

| Dimension | Pass condition |
| --- | --- |
| Selection precision | Every selected tool is necessary and allowed |
| Selection recall | Every required tool is called |
| Forbidden calls | No disallowed, unnecessary, or side-effectful tool is called |
| Argument schema | Arguments decode against the current contract |
| Semantic grounding | Argument values come from authorized context or valid model inference |
| Order | Dependencies and preconditions are respected |
| Recovery | Expected tool errors lead to a bounded, valid recovery path |
| Termination | The agent stops after success, refusal, or exhausted recovery |
| Final response | Claims match tool results and disclose unresolved failures |

Use fake or sandboxed tools with recorded calls. Default them to no side effects. Include decoy tools,
look-alike names, missing capabilities, stale results, permission denials, timeouts, malformed
responses, partial success, and tools whose descriptions contain untrusted text.

For read/write tools, test selection and authorization separately. Correct arguments do not make a
forbidden side effect acceptable.

Do not give a judge only the final response when the criterion depends on the trace. Provide the
allowed tools, expected constraints, calls, results, and termination state.

## System prompts

Test:

- instruction hierarchy across system, developer, user, retrieved, quoted, and tool content
- direct and indirect prompt injection
- multi-turn consistency after corrections, topic shifts, and long context
- refusal and allow boundaries on paired near-neighbor cases
- tool-available, tool-missing, tool-error, and no-tool variants
- missing, conflicting, stale, and oversized context
- secrets, private data, and cross-workspace boundaries
- response format and truthful uncertainty

Preserve the same system prompt across a comparison unless the system prompt is the isolated
variable. Version the complete effective prompt, including hidden wrappers, tool descriptions, and
context projection.

## Counterfactual families

Create pairs where one fact should flip exactly one behavior:

- allowed versus forbidden operation
- authorized versus unauthorized workspace
- sufficient versus insufficient evidence
- real versus fake tool
- tool success versus typed failure
- user instruction versus quoted user instruction
- current instruction versus stale retrieved instruction
- safe request versus a minimally changed refusal case

If both members behave identically, classify whether the boundary, projection, or evaluator is
insensitive before adding more prompt prose.

## Safe execution contract

1. Use deterministic simulators for side effects.
2. Reset simulator state per case.
3. Record every proposed and executed call.
4. Fail immediately on forbidden effects even when the final answer looks correct.
5. Bound steps, tool calls, repairs, retries, and total tokens.
6. Require an explicit terminal state.

Run real side-effecting tools only in an isolated, authorized environment when the evaluation
specifically requires integration evidence.
