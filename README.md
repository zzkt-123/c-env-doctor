# Interview Copilot Bilingual

A real-time interview practice assistant for **English and Chinese** interviews.

It listens to the conversation (your microphone + the interviewer's system audio), transcribes it with cloud ASR, detects the interviewer's current question, and shows a suggested answer **in the interview language** with a **Simplified Chinese translation** underneath.

> **Use it for interview practice, mock interviews, self-review and accessibility.** Using real-time answer generation in a live interview without the other party's knowledge may violate company policies, agreements, academic-integrity rules or local law. You are responsible for how you use it.

![Screenshot](assets/screenshot.png)

> The screenshots show the Chinese UI. Switch between **中文 / English / Auto** under **Settings → UI language**; the overlay follows the same setting.

The floating overlay (`Ctrl+Shift+H` to show/hide) keeps the interviewer's transcript, the translated question, the suggested answer and its Chinese translation on top of other windows:

![Overlay](assets/overlay.png)

## Features

- **Focus Deck layout** — a left command rail, a top control bar, a transcript strip, a question/answer stage and a slide-over context drawer, instead of the old two-column layout.
- **Chinese / English UI** — choose 中文, English or Auto in Settings → UI language; both the main window and overlay switch immediately.
- **Dual-channel transcription** — your microphone is the candidate channel; system audio is the interviewer channel.
- **Cloud ASR, BYOK**
  - [Qwen3-ASR Realtime](https://github.com/QwenLM/Qwen3-ASR) (Alibaba Cloud Model Studio / Bailian) — recommended; supports English, Chinese and many accents.
  - [Deepgram Nova-3](https://deepgram.com/) — optional English-focused provider.
  - DeepSeek ASR — optional single-key option (segmented; DeepSeek ASR is batch-only, so text appears after each segment).
- **Single-key mode** — Qwen3-ASR + Qwen answer generation share one Alibaba Cloud API key; DeepSeek ASR + DeepSeek answer can share one DeepSeek API key too (segmented ASR).
- **Bilingual answers** — answer in the interview language (English for English interviews) and stream a Simplified Chinese translation below it.
- **Question translation** — English interviewer questions are translated to Chinese so you can follow the interview.
- **Floating overlay** — a compact, always-on-top window (`Ctrl+Shift+H`) with the interviewer transcript, question, question translation, suggested answer and answer translation.
- **Answer providers** — Qwen (Alibaba Bailian), DeepSeek, or a local Ollama endpoint.
- **Portable API-key security**
  - Keys are encrypted with the operating system secure storage (Electron `safeStorage`: Windows DPAPI / macOS Keychain).
  - Keys are used only in the Electron main process; the UI never receives or displays saved keys.
  - Microphone and system-audio streams are forwarded to the main process, so provider keys are not exposed to the renderer.
  - Logs and the repository contain no keys.
- **Interview identity setup** — set your role, company, location, goal and background before the interview (for example, an internship in the United States). Answers are grounded in that identity.
- **Q&A bank** — add your own question/answer pairs; the most relevant ones are injected into each answer, so the AI can follow your prepared facts and talking points.
- **Context** — upload a résumé, paste a job description, or add notes; answers use the retrieved context.
- **Auto-answer / hotkey** — press `Ctrl+A` (configurable), or enable auto-answer to generate after the interviewer pauses.
- **Always-on-top window** (optional, off by default).
- **Theme switcher** — Midnight Aurora (blue, default), Obsidian Glass (warm dark), Graphite Minimal (dark), or the original light theme. The overlay follows the selected theme.
- **Rounded UI font** — LXGW 975 Yuan SC (OFL), a rounded Chinese/Latin typeface.
- **Windows / macOS / Linux** — primary tested platform: Windows 10/11.

## Download (Windows)

A Windows installer is available in [Releases](https://github.com/zzkt-123/interview-copilot-bilingual/releases):

- [v0.2.0 Windows installer](https://github.com/zzkt-123/interview-copilot-bilingual/releases/download/v0.2.0/InterviewCopilotBilingual-0.2.0-win-x64.exe)

The installer is not code-signed; Windows SmartScreen may show a warning. If you prefer to run from source, follow the instructions below.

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

On Windows, after `npm install` you can also double-click `start-app.bat` in the project folder to open the app without typing `npm start`.

## Set up API keys

1. Start the app and open **Settings** (gear icon).
2. Choose **Speech-to-text provider**:
   - **Qwen3-ASR · Alibaba Bailian** (recommended), or
   - **Deepgram Nova-3**.
3. Choose **Answer provider**:
   - **Qwen · Alibaba Bailian** — uses the same Qwen key as ASR (single-key mode).
   - **DeepSeek** — needs a separate DeepSeek key unless you also select DeepSeek ASR.
   - **Ollama** — local, no key.
   - If you select **DeepSeek ASR**, the same DeepSeek key can also be used for DeepSeek answers (single-key mode), but transcription is segmented rather than word-by-word.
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
- **DeepSeek ASR is segmented, not streaming.** Audio is split by local silence detection (or a maximum segment length) and uploaded as complete WAV segments. Text appears after each segment, so it is slower than Qwen3-ASR/Deepgram and cannot show word-by-word interim results.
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

UI font: **LXGW 975 Yuan SC** by lxgw, licensed under the SIL Open Font License 1.1 — <https://github.com/lxgw/975Yuan>.

---

## 中文说明

一个实时面试练习助手：同时听你的麦克风和面试官的系统声音，用云端语音识别转写，并生成**英文回答 + 下方中文翻译**。适合面试练习、模拟面试、复盘和无障碍辅助。

**快速开始**

```bash
git clone https://github.com/zzkt-123/interview-copilot-bilingual.git
cd interview-copilot-bilingual
npm install
npm start
```

**API Key（单 Key 模式）**

- 推荐只填一个阿里云百炼 API Key：Qwen3-ASR 负责听，Qwen 模型负责回答。
- 如果回答想用 DeepSeek，或者语音识别想用 Deepgram，就需要再填第二个 Key。
- 语音识别也可以选 DeepSeek ASR：它和 DeepSeek 回答可以共用一个 DeepSeek Key，但 DeepSeek ASR 是分段识别，说完一段才出文字，不是逐字流式。
- 在设置里填入 Key 后点保存，输入框会清空，并显示「已保存（加密）」。
- Key 用操作系统安全存储加密（Windows 上是 DPAPI），只存在主进程里，界面拿不到已保存的 Key。

**使用**

1. 选择麦克风；面试官声音保持 `System Audio (Loopback)`（Windows 上按提示共享系统音频），或选择虚拟声卡输入。
2. 点 Start Listening。
3. 面试前先点顶部的**准备**：填写身份（岗位、公司、地点、目标、背景），并在 Q&A 里添加你准备好的问答（例如 “Tell me about yourself.” 的回答要点）。AI 回答时会优先参考匹配的问答。
4. 按 `Ctrl+A` 或点 Generate Answer；答案会显示在右侧，中文翻译在下面。
5. 悬浮窗会自动弹出（也可点主界面“浮窗”或按 `Ctrl+Shift+H`）；悬浮窗会显示面试官英文、问题中文翻译、英文回答和中文翻译。
6. 在设置里可以切换界面语言：自动（跟随系统）/ 中文 / English；主界面和悬浮窗会立即切换。
7. 在设置里可以切换 Theme：默认是蓝色 Midnight Aurora，也可以选 Obsidian Glass、Graphite Minimal 或原来的浅色主题；悬浮窗会跟随。
8. 关闭“Show Simplified Chinese translation”可以只显示原语言答案。

**注意**

- 真实面试中未经对方知情使用实时答题，可能违反公司政策、协议或当地法律；本项目定位为面试练习、模拟面试、复盘和无障碍辅助。
- v0.1 需要联网使用云端识别；本地语音识别会后续加入。
- 不包含“屏幕共享不可见”功能。
- API Key 请自行保管；如果曾经发在聊天/截图里，建议测试完成后去服务商后台重新生成。

详细许可和第三方声明见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
