# Chat lifecycle

The lifecycle is the contract between the chat engine and the features that hook into it (masking, tool calls, the outbound snapshot). It is built into the app: there is no plugin system (see [ADR 0006](adr/0006-built-in-tools-no-plugin-system.md), which replaced ADR 0003). This document is the reference for the engine in epic E03. Decisions behind it: [ADR 0002](adr/0002-raw-storage-masking-at-boundary.md).

## Stages of one turn

| # | Stage | Hook kind | What happens |
|---|---|---|---|
| 1 | `turn:start` | observe | The user sent a message (raw text and attachments). |
| 2 | `attachment:transform` | gate | Attachments are checked; with a masker active, images are warned about or blocked because their content cannot be masked. |
| 3 | `input:transform` | transform | Masking of the user input. Maskers run first (by priority). |
| 4 | `context:build` | transform | History, project instructions and the tool list are assembled. The whole history is re-masked. |
| 5 | `request:before` | gate | The final outbound payload. Last audit; any gate may block the request. The payload is saved as the outbound snapshot. |
| 6 | `provider:call` | (core) | The provider streams normalized events: `text_delta`, `tool_call`, `usage`, `done`. |
| 7 | `stream:chunk` | transform | Each chunk passes through the buffered stream unmasker (masks can be split across chunks). |
| 8 | `tool:before` | gate + transform | A tool call from the model: the arguments are unmasked, the user approves if required. |
| 9 | `tool:after` | transform | The tool result is masked again before it goes back to the model; the flow returns to stage 5. |
| 10 | `response:complete` | observe | The full answer exists. |
| 11 | `render:transform` | transform | What is shown on screen (real values, highlighted masks). |
| 12 | `turn:persist` | observe | The turn is written to the database (raw text, snapshot, usage). |
| 13 | `turn:end` | observe | Cleanup. |

## Rules
- **Deterministic tokens:** within a chat the same value always maps to the same placeholder (`<EMAIL_1>`, `<IP_2>`, `<HOST_1>`).
- **Vault:** a per-chat mapping with `mask`, `maskAll`, `unmask` and `unmaskDeep`; deleted together with the chat.
- **Stream unmasker:** provided by the core. It buffers a partial placeholder (`<EMA` + `IL_1>`) until it can be resolved.
- **Tool calls:** arguments are unmasked only after approval and only for execution; results are masked again before returning to the model.
- **Fail-closed:** a `critical` hook that throws or times out blocks the request. Non-critical hook errors are logged and skipped.
- **Ordering:** `priority` orders transform hooks; maskers first, loggers last. Observe hooks run in parallel and cannot change data.
- **Outbound snapshot:** stored on the message, already masked, so showing it leaks nothing new. The UI shows it as "what the model saw".

## Provider interface (normalized)
```ts
interface Provider {
  id: string;
  auth: AuthMethod[];            // "oauth" | "apiKey"
  listModels(): Promise<Model[]>;
  stream(req: NormalizedRequest): AsyncIterable<NormalizedEvent>;
}
```

## Screens that expose the lifecycle
See [docs/wireframes/README.md](../wireframes/README.md): the masked-value rows and "what the model saw" panel (stages 3, 5, 11), the masking switch under the composer (stage 3), and the tool approval dialog (stage 8).
