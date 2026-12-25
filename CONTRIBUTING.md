# Contributing

Thanks for helping improve Interview Copilot Bilingual.

## Development setup

```bash
npm install
npm start        # run the app
npm test         # unit tests (node:test)
npm run lint     # ESLint
npm run format   # Prettier (write)
```

Node 18+ is required (Node 24 tested).

## Project layout

```
src/main/       Electron main process (settings, secrets, STT, LLM, IPC)
src/main/stt/   Qwen3-ASR Realtime and Deepgram Nova-3 WebSocket clients
src/renderer/   UI, audio capture, transcript and answer display
test/           Unit tests
```

See [README.md](README.md) and [SECURITY.md](SECURITY.md).

## Pull requests

- Keep changes focused and add or update tests when behavior changes.
- Never commit API keys, `.env` files, `secrets.json`, or personal audio/transcripts.
- Preserve the MIT attribution in `LICENSE` and `THIRD_PARTY_NOTICES.md`.
- Run `npm test`, `npm run lint`, and `npm run format:check` before opening a PR.
