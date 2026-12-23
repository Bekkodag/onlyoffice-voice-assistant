# Dasturchilar uchun

## Tuzilishi

| Papka | Vazifasi |
|---|---|
| `plugin/` | ONLYOFFICE paneli (oddiy HTML va JavaScript, yig'ish shart emas) |
| `cmd/ovoz/` | «Ovoz yordamchisi»: Go'da yozilgan, uchala tizim uchun bitta kod |
| `packaging/` | whisper.cpp'ni yig'ish, o'rnatish fayllari va nutq modelini tayyorlash |
| `tests/` | panel testlari |

ONLYOFFICE'ning macOS varianti mikrofondan foydalana olmaydi, shuning uchun ovozni alohida dastur yozadi. U whisper.cpp serverini tasodifiy portda ochadi va panelga `127.0.0.1:47820` da xizmat qiladi. Har so'rovda `X-Ovoz-Token` kodi talab qilinadi. Dastur ochilganda panelni ONLYOFFICE'ning foydalanuvchi papkasiga qo'yadi va kodni `scripts/pairing.js` ga yozadi.

| So'rov | Vazifasi |
|---|---|
| `GET /status` | holat, ovoz balandligi, model yuklanishi va matnga aylantirish jarayoni |
| `POST /start`, `/stop`, `/cancel` | yozish; `/stop` matnni qaytaradi |
| `POST /autostart?on=1` | kompyuter yonganda ochilish |
| `/llm/models`, `/llm/chat/completions`, `/llm/audio/speech` | `X-Ovoz-Base` manzilidagi modelga uzatish (CORS cheklovisiz) |

## Yig'ish va sinash

Go, C kompilyatori va CMake kerak. Windows'da Git Bash, Visual Studio Build Tools, MinGW va Inno Setup 6.

```bash
npm run build                       # dist/ ichida joriy tizimning o'rnatish fayli
go test ./...                       # yordamchi dastur
npm test                            # panel mantig'i
npm install --no-save playwright && npm run test:panel
```

47820-port band bo'lsa, panel testi ishlamaydi: avval o'rnatilgan dasturni yoping. Haqiqiy model bilan sinash uchun `OVOZ_ENGINE` va `OVOZ_TEST_MODEL` ni bering, bitta faylni sinash uchun `ovozli-yordamchi --transcribe fayl.wav`.

## Reliz

`package.json` va `plugin/config.json` dagi versiyani oshiring, `CHANGELOG.md` ga yozing va `main` ga qo'shing. Uchala tizimda testlar o'tsa, reliz o'zi chiqadi.

Nutq modeli `model-1` relizida turadi. Yangi model uchun `packaging/prepare-model.sh` va `.github/workflows/model.yml` dagi teg, keyin `cmd/ovoz/engine.go` dagi manzil va SHA-256 almashtiriladi.
