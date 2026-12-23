# Voice Assistant for ONLYOFFICE

Explain a task out loud in Uzbek. AI analyses what you said and writes it into your ONLYOFFICE document. Works on Windows, macOS and Linux. The interface is in Uzbek.

[O'zbekcha](README.md)

## Install

Install [ONLYOFFICE Desktop Editors](https://www.onlyoffice.com/download-desktop.aspx) and open it once first.

- **Windows:** run [the installer](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-windows-setup.exe). If SmartScreen appears, choose **More info → Run anyway**.
- **macOS 13.3+:** open [the DMG](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-macos.dmg), drag the app to Applications and open it. If macOS blocks it, use **System Settings → Privacy & Security → Open Anyway**. Allow the microphone.
- **Ubuntu 22.04+, Debian 12+:** install [the .deb](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-linux-amd64.deb). Elsewhere, unpack [the archive](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-linux-amd64.tar.gz) and run `install.sh`.

The builds are not signed with a paid certificate, which is why the system warns you.

## First use

1. Restart ONLYOFFICE. The panel is already installed: **Plugins → Voice Assistant**.
2. Wait for the 539 MB speech model to download (once).
3. In **Sozlamalar** (Settings) pick an AI service, paste your token and press **Saqlash va tekshirish**. OpenAI, Gemini, OpenRouter, Ollama and any OpenAI-compatible server work.
4. Press the microphone, talk, press it again. Check the result and press **Hujjatga qo'yish** to insert it.

## Privacy

Speech is transcribed on your computer and only text goes to the AI service, unless you choose a server speech-to-text model in the settings. The token is stored unencrypted in ONLYOFFICE's local storage.

Developer notes (in Uzbek): [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). License: [GNU AGPL v3](LICENSE).
