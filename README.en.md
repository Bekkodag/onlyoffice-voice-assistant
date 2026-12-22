# Voice Assistant for ONLYOFFICE

Explain a task out loud in Uzbek. The plugin turns your speech into text, the AI model you choose analyses it and writes it up, and you insert the result into the document.

[O'zbekcha](README.md)

> **Early version (0.2.0).** ONLYOFFICE Desktop on macOS only. The interface is in Uzbek.

The macOS build of ONLYOFFICE Desktop cannot use the microphone, so there are two parts: a menu bar app (`helper/`) that records and transcribes locally with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and the Uzbek [rubaiSTT v2](https://huggingface.co/islomov/rubaistt_v2_medium) model, and an ONLYOFFICE panel (`plugin/`) that sends the text to any OpenAI-compatible model.

## Install

You need macOS 13+, ONLYOFFICE Desktop Editors 8.2+, [Homebrew](https://brew.sh) and Xcode Command Line Tools.

```bash
git clone https://github.com/Bekkodag/onlyoffice-voice-assistant.git
cd onlyoffice-voice-assistant
./tools/install-mac.sh
```

Allow the microphone, install `dist/ovozli-yordamchi.plugin` through **Plugins → Plugin Manager → Install plugin manually**, then open the panel's settings (Sozlamalar) and enter the pairing code copied from the menu bar icon, your model's base URL and API token.

## Privacy

By default audio stays on your Mac and only text goes to your model server. If you pick a server speech-to-text model, the recording goes to that server too. The API token is stored unencrypted in ONLYOFFICE's local storage.

## License

[GNU AGPL v3](LICENSE). ONLYOFFICE plugin SDK files in `plugin/vendor/` © Ascensio System SIA, AGPL v3. The speech model is not included; it is Apache-2.0.
