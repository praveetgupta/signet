# Signet engine protocol

The desktop shell and `signet_engine` communicate over newline-delimited JSON on the engine process's standard input and output. The engine is local-only: it does not open a network listener, and the shell never exposes credentials to the renderer beyond the lifetime of one invocation.

## Process lifecycle

The Tauri shell owns one supervised engine process:

```text
python -m signet_engine serve
```

Development overrides:

- `SIGNET_ENGINE_PYTHON`: Python interpreter containing the engine dependencies.
- `SIGNET_ENGINE_DIR`: source checkout used for `PYTHONPATH`.
- `SIGNET_ENGINE_BIN`: prebuilt engine executable used instead of Python.

The shell queues requests, writes one active request at a time, restarts the process after failure, and fails requests that were actively running. Queued requests survive a restart because they have not yet reached the engine.

## Frames

The first stdout frame is:

```json
{"type":"ready","version":"0.1.0"}
```

A request is one JSON object followed by `\n`:

```json
{
  "id": "client-generated-uuid",
  "args": ["doctor"],
  "env": {}
}
```

`env` is intended for short-lived secrets such as `SIGNET_APPLE_PASSWORD`. It is applied only while that request runs and is restored afterward. Secret values must never be persisted by the shell.

Progress lines are tagged with the request id:

```json
{"id":"client-generated-uuid","type":"progress","line":"42% installing"}
```

Unsolicited device events use:

```json
{"type":"event","name":"devices","data":{}}
```

The final response is exactly one result frame:

```json
{"id":"client-generated-uuid","type":"result","ok":true,"data":{},"error":null}
```

## Cancellation and timeout

Cancellation is intentionally coarse because `pymobiledevice3` operations cannot always be interrupted safely midway. Cancelling the active request terminates and restarts the engine process. This prevents a cancelled install/signing operation from consuming later unrelated requests, but it is not a guarantee that already-performed device-side work can be rolled back.

Every request has a timeout chosen by the caller. The default shell timeout is 30 minutes because large IPAs and network provisioning can legitimately take minutes on slow connections.

## Validation and redaction

The renderer validates payload shape at the TypeScript boundary before trusting engine data. The shell redacts request-secret values from progress frames and error text before forwarding them to the UI. Device pairing files, private keys, Apple IDs, passwords, 2FA codes, session tokens, and full device identifiers must not be emitted in diagnostics.

## Shutdown

A shutdown request is:

```json
{"type":"shutdown"}
```

The shell also relies on process ownership (`kill_on_drop`) so closing the app cannot leave an orphaned engine process.
