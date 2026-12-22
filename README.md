# Ovozli yordamchi: ONLYOFFICE uchun plagin

Masalani ovoz bilan tushuntirasiz, plagin uni matnga aylantiradi, siz tanlagan AI model tahlil qilib yozadi. Natijani ko'rib, hujjatga qo'yasiz.

[English](README.en.md)

> **Sinov bosqichida (0.2.0).** Hozircha faqat macOS'dagi ONLYOFFICE Desktop uchun.

<p>
<img src="docs/images/recording.png" width="240" alt="Panel ovoz yozmoqda">
<img src="docs/images/result.png" width="240" alt="Tayyor natija va hujjatga qo'yish tugmasi">
<img src="docs/images/settings.png" width="240" alt="Panel sozlamalari">
</p>

## Qanday ishlaydi

ONLYOFFICE Desktop'ning macOS varianti mikrofondan foydalana olmaydi, shuning uchun ish ikkiga bo'lingan:

1. **Ovoz yordamchisi** (`helper/`) menyu satrida turadi. Mikrofondan yozadi va [whisper.cpp](https://github.com/ggml-org/whisper.cpp) hamda o'zbekcha [rubaiSTT v2](https://huggingface.co/islomov/rubaistt_v2_medium) modeli bilan matnga aylantiradi.
2. **Panel** (`plugin/`) matnni OpenAI API'ga mos istalgan modelga beradi va natijani hujjatga qo'yadi.

Uch xil natija bor: masala bayoni (kontekst, maqsad, talablar, ochiq savollar), tayyor matn va faqat tozalangan nutq.

## Kerak bo'ladi

- macOS 13 yoki yangisi va mikrofon (Apple M4 Pro'da sinalgan)
- [ONLYOFFICE Desktop Editors](https://www.onlyoffice.com/download-desktop.aspx) 8.2 yoki yangisi (10.0'da sinalgan)
- [Homebrew](https://brew.sh) va Xcode Command Line Tools (`xcode-select --install`)
- OpenAI API'ga mos AI model: o'z serveringiz yoki bulut xizmati

## O'rnatish

1. Terminal'da:
   ```bash
   git clone https://github.com/Bekkodag/onlyoffice-voice-assistant.git
   cd onlyoffice-voice-assistant
   ./tools/install-mac.sh
   ```
   Birinchi safar nutq modeli yuklab olinadi va tayyorlanadi, bu bir necha daqiqa oladi.
2. macOS so'raganda «Ovoz yordamchisi»ga mikrofon ruxsatini bering.
3. ONLYOFFICE'da **Plugins → Plugin Manager → Install plugin manually** orqali `dist/ovozli-yordamchi.plugin` faylini tanlang.
4. Panelda «Sozlamalar»ni oching: menyu satridagi mikrofon belgisidan nusxalangan ulanish kodini, model manzili va API tokenni kiriting, «Saqlash va tekshirish»ni bosing.

## Maxfiylik

- Odatda ovoz Mac'dan chiqmaydi, model serveriga faqat matn yuboriladi. Sozlamada serverdagi STT tanlansa, ovoz yozuvi ham o'sha serverga boradi.
- Yordamchi dastur faqat `127.0.0.1` da ishlaydi va ulanish kodini talab qiladi. whisper.cpp serveri (47821-port) ham faqat `127.0.0.1` da, lekin kodsiz ishlaydi. U mikrofonga kira olmaydi.
- API token ONLYOFFICE'ning mahalliy xotirasida shifrlanmasdan saqlanadi.

## Aniqligi

FLEURS to'plamidagi 100 ta qisqa o'zbekcha yozuvda so'z xatosi (WER) 10,6 %, 72–119 soniyalik 9 ta yozuvda 6,1 %. Model shu to'plamda ham o'qitilgan, shuning uchun jonli nutqda xato ko'proq bo'lishi mumkin.

## Dasturchilar uchun

| Buyruq | Vazifasi |
|---|---|
| `npm test` | asosiy mantiq testlari |
| `npm run test:panel` | panelni soxta server bilan Chromium'da sinash ([Playwright](https://playwright.dev) kerak) |
| `npm run build` | `dist/` ga plagin va (macOS'da) dasturni yig'ish |

Dastur sozlamasi: `~/Library/Application Support/OvozYordamchi/config.json`. `v0.2.0` ko'rinishidagi teg qo'yilsa, reliz avtomatik chiqadi.

## Litsenziya

[GNU AGPL v3](LICENSE). `plugin/vendor/` dagi ONLYOFFICE plagin SDK fayllari © Ascensio System SIA, AGPL v3. Nutq modeli repoga kirmaydi, uning litsenziyasi Apache-2.0.
