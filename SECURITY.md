# Security Policy

## Reporting a vulnerability

Please report security issues privately using GitHub's **Security advisories** ("Report a vulnerability") on this repository. Do not open a public issue for key-handling or data-leak problems.

## Where API keys live

- API keys are entered in the app's Settings dialog and sent to the Electron main process through IPC.
- The main process encrypts each key with `safeStorage.encryptString()` and stores only the ciphertext in `userData/secrets.json`:
  - Windows: DPAPI, bound to the current Windows user account.
  - macOS: Keychain-backed.
  - Linux: the available desktop secret store; if `safeStorage` is unavailable, keys are not persisted.
- The renderer never receives saved key values. `get-settings` returns only a boolean `secretStatus` map.
- The renderer cannot request a key. It can only save a new value, delete one, or clear all.
- Keys are not written to `settings.json`, logs, crash reports, `.env.example`, or the repository.
- Audio capture happens in the renderer, but **STT network connections are made in the main process** (Deepgram and Qwen3-ASR WebSockets), so the STT key is not present in renderer code or DevTools.
- LLM requests are also made in the main process.

## Known trade-offs and remaining risk

- `safeStorage` protects keys at rest against copying the file to another account/machine, but any code running as the same OS user (including malware) may be able to decrypt them. This is a limitation of local desktop apps.
- The renderer has `contextIsolation: true` and `nodeIntegration: false`. The CSP is `connect-src 'self'`; the renderer does not talk to third-party APIs.
- Settings, identity/profile fields, knowledge-base content and the Q&A bank (not keys) are stored unencrypted in `userData` for convenience.

## Data handling

- Microphone/system audio is sent to the selected ASR provider (Qwen / Deepgram / DeepSeek).
- With DeepSeek ASR, complete WAV segments (not an endless stream) are uploaded to DeepSeek's `/v1/tools/asr` endpoint.
- Transcript text, recent dialogue, identity/profile fields, matching Q&A entries and selected knowledge-base excerpts are sent to the selected answer provider (Qwen / DeepSeek / Ollama).
- Ollama and a future local ASR option keep the respective data local.
- No telemetry or analytics is sent to the project authors.

## If a key is exposed

Revoke it in the provider console, create a new key, and update it in the app. The app has a **Clear all saved API keys** button.

## Secure reporting

Please include the affected version, steps to reproduce, and whether audio/transcripts or keys may have been exposed. Do not include real API keys in a report.
