# Interview Copilot Bilingual

A real-time interview practice assistant for **English and Chinese** interviews.

It listens to the conversation (your microphone + the interviewer's system audio), transcribes it with cloud ASR, detects the interviewer's current question, and shows a suggested answer **in the interview language** with a **Simplified Chinese translation** underneath.

> **Use it for interview practice, mock interviews, self-review and accessibility.** Using real-time answer generation in a live interview without the other party's knowledge may violate company policies, agreements, academic-integrity rules or local law. You are responsible for how you use it.

![Screenshot](assets/screenshot.png)

## Features

- **Dual-channel transcription** — your microphone is the candidate channel; system audio is the interviewer channel.
- **Cloud ASR, BYOK**
  - [Qwen3-ASR Realtime](https://github.com/QwenLM/Qwen3-ASR) (Alibaba Cloud Model Studio / Bailian) — recommended; supports English, Chinese and many accents.
  - [Deepgram Nova-3](https://deepgram.com/) — optional English-focused provider.
- **Single-key mode** — Qwen3-ASR + Qwen answer generation share one Alibaba Cloud API key.
- **Bilingual answers** — answer in the interview language (English for English interviews) and stream a Simplified Chinese translation below it.
- **Answer providers** — Qwen (Alibaba Bailian), DeepSeek, or a local Ollama endpoint.
- **Portable API-key security**
  - Keys are encrypted with the operating system secure storage (Electron `safeStorage`: Windows DPAPI / macOS Keychain).
  - Keys are used only in the Electron main process; the UI never receives or displays saved keys.
  - Microphone and system-audio streams are forwarded to the main process, so provider keys are not exposed to the renderer.
  - Logs and the repository contain no keys.
- **Context** — upload a résumé, paste a job description, or add notes; answers use the retrieved context.
- **Auto-answer / hotkey** — press `Ctrl+A` (configurable), or enable auto-answer to generate after the interviewer pauses.
- **Always-on-top window** (optional, off by default).
- **Windows / macOS / Linux** — primary tested platform: Windows 10/11.

## Requirements

- Node.js 18+ (tested with Node 24)
- An API key:
  - **Recommended**: one Alibaba Cloud Model Studio (Bailian) API key for Qwen3-ASR + Qwen answers.
  - Optional: DeepSeek API key for DeepSeek answers; Deepgram API key for Deepgram ASR.

## Quick start (from source)

```bash
git clone https://github.com/zzkt-123/interview-copilot-bilingual.git
cd interview-copilot-bilingual
npm install
npm start
```

If Electron's binary download is slow, set a mirror before `npm install`, for example:

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install
```

On Windows PowerShell:

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
npm install
```

## Set up API keys

1. Start the app and open **Settings** (gear icon).
2. Choose **Speech-to-text provider**:
   - **Qwen3-ASR · Alibaba Bailian** (recommended), or
   - **Deepgram Nova-3**.
3. Choose **Answer provider**:
   - **Qwen · Alibaba Bailian** — uses the same Qwen key as ASR (single-key mode).
   - **DeepSeek** — needs a separate DeepSeek key.
   - **Ollama** — local, no key.
4. Paste the key(s) and click **Save**. The key inputs stay empty after saving; a badge shows `已保存（加密）` / `Saved (encrypted)`.
5. Region defaults to China (Beijing). Leave **Workspace ID** empty unless you specifically use a workspace-specific endpoint; the legacy DashScope endpoint works with the API key shown in the Bailian console. If you use a workspace-specific endpoint, paste its Workspace ID.

### Where to get keys

- Alibaba Cloud Model Studio / Bailian: <https://bailian.console.aliyun.com/> → API-KEY
- DeepSeek: <https://platform.deepseek.com/api_keys>
- Deepgram: <https://console.deepgram.com/>

## How to use

1. Select **Your microphone**.
2. Select **Interviewer audio**: keep `System Audio (Loopback)` (on Windows, share the system audio when prompted), or pick a virtual audio input device.
3. Optionally set **Transcript language** to `English`, `中文`, or `Auto` (English / 中文 / mixed).
4. Click **Start Listening**.
5. Press `Ctrl+A` or click **Generate Answer**. The detected question appears in **Current Question**, and the answer appears in **Answer** with the Chinese translation below it.
6. On Windows, if `System Audio (Loopback)` is unavailable, you can route the meeting output to a virtual audio device (for example VB-Cable) and select that input as **Interviewer audio**.

## Bilingual output

- `Answer language = Follow question` (default): English question → English answer + Chinese translation; Chinese question → Chinese answer (no duplicate translation).
- `Answer language = English`: always answer in English and translate to Chinese.
- `Answer language = 中文`: answer in Chinese.
- Turn **Show Simplified Chinese translation below the answer** off to disable the translation stage.

## Privacy and API-key security

- Audio is sent **only** to the speech-recognition provider you select.
- The transcript, context and question are sent **only** to the answer provider you select.
- API keys are encrypted before being written to `userData/secrets.json` using Electron `safeStorage`. On Windows this uses DPAPI, bound to your Windows user account.
- Keys are never written to `settings.json`, the repository, `.env.example`, logs, or the renderer.
- The renderer has no `getSecret` API; it only sends new key values to the main process.
- If you share your computer or suspect a key was exposed, revoke it in the provider console and create a new one. Use restricted keys and spending limits where the provider supports them.

See [SECURITY.md](SECURITY.md) for details.

## Known limitations / roadmap

- **Cloud ASR is required in v0.1.** A local ASR provider (Qwen3-ASR 0.6B) is planned; the STT layer is already provider-based so it can be added without rewriting the UI.
- The Windows system-audio capture depends on Chromium's loopback support; virtual audio devices remain a fallback.
- Accuracy for strong accents/dialects and noisy rooms depends on the ASR provider and audio quality. Qwen3-ASR and Deepgram are selected for strong English/Chinese performance, but test with your own recordings.
- The compact, screen-share-invisible overlay is **not** included. The app intentionally does not hide itself from screen sharing.
- No macOS/Linux installers are built by default in this release; source runs on all platforms.

## Development

```bash
npm test          # unit tests
npm run lint      # ESLint
npm run dist:win  # Windows installer via electron-builder
```

## License

MIT — see [LICENSE](LICENSE).

This project is based on [ericwang915/interview-copilot](https://github.com/ericwang915/interview-copilot) (MIT, Copyright (c) 2026 ericwang915). The upstream license text and attribution are preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
