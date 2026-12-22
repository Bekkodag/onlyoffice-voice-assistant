<div align="center">

<img src="packaging/icon.png" width="88" alt="">

# Ovozli yordamchi

**Masalani ovoz bilan tushuntiring, AI uni tahlil qilib, ONLYOFFICE hujjatingizga yozib beradi.**

Windows · macOS · Linux

[**Windows uchun yuklab olish**](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-windows-setup.exe) ·
[**macOS uchun**](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-macos.dmg) ·
[**Linux uchun**](#linux)

[English](README.en.md)

</div>

| 1. Gapirasiz | 2. AI o'ylaydi | 3. Matn tayyor |
|---|---|---|
| <img src="docs/images/recording.png" width="240" alt="Qizil tugma yonib turibdi, ovoz yozilmoqda"> | <img src="docs/images/thinking.png" width="240" alt="Bosqichlar ro'yxatida model o'ylayotgani ko'rinib turibdi"> | <img src="docs/images/result.png" width="240" alt="Tayyor matn va «Hujjatga qo'yish» tugmasi"> |

## O'rnatish

Avval [ONLYOFFICE Desktop Editors](https://www.onlyoffice.com/download-desktop.aspx) o'rnatilgan va kamida bir marta ochilgan bo'lsin. So'ng o'z tizimingizni tanlang.

### Windows

1. [O'rnatish faylini yuklab oling](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-windows-setup.exe) va oching.
2. «Windows protected your PC» degan ko'k oyna chiqsa, **More info**, keyin **Run anyway**ni bosing. [Nega bunday chiqadi?](#nega-tizim-ogohlantiryapti)
3. **Keyingi** va **O'rnatish** tugmalarini bosing.

### macOS

1. [DMG faylni yuklab oling](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-macos.dmg) va oching.
2. «Ovoz yordamchisi»ni yonidagi **Applications** papkasiga sudrab o'tkazing va o'sha yerdan oching.
3. macOS dasturni ochmasa, oynani yoping. **System Settings → Privacy & Security** bo'limining pastidagi **Open Anyway** tugmasini bosing. [Nega bunday chiqadi?](#nega-tizim-ogohlantiryapti)
4. Mikrofon so'ralganda **Allow**ni bosing.

### Linux

**Ubuntu 22.04+, Debian 12+, Mint 21+:** [.deb faylni yuklab oling](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-linux-amd64.deb), uni ikki marta bosib o'rnating va dasturlar ro'yxatidan **Ovoz yordamchisi**ni oching.

**Boshqa tizimlar:** [arxivni yuklab oling](https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/latest/download/ovozli-yordamchi-linux-amd64.tar.gz), oching va ichidagi `install.sh` ni ishga tushiring.

## Birinchi marta ishlatish

1. **ONLYOFFICE'ni yopib, qayta oching.** Panel o'zi o'rnatilgan bo'ladi.
2. Hujjat oching. Yuqoridagi **Plugins** (Plaginlar) yorlig'idan **Ovozli yordamchi**ni bosing. ONLYOFFICE ingliz tilida bo'lsa, u **Voice Assistant** deb yoziladi.
3. Nutq modeli yuklanishini kuting (539 MB). Bu faqat bir marta bo'ladi, qancha qolgani panelda ko'rinadi.
4. Paneldagi **Sozlamalar**da AI xizmatini tanlang, tokenni qo'ying va **Saqlash va tekshirish**ni bosing.

<img src="docs/images/settings.png" width="260" alt="Sozlamalar: xizmat, manzil, token va model">

### AI xizmatini qayerdan olaman?

Token bu AI xizmati sizni tanishi uchun beriladigan maxfiy kod. Uni hech kimga bermang.

| Xizmat | Token qayerdan olinadi |
|---|---|
| OpenAI (ChatGPT) | [platform.openai.com/api-keys](https://platform.openai.com/api-keys). Pullik, ChatGPT obunasidan alohida to'lanadi |
| Google Gemini | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| OpenRouter | [openrouter.ai/keys](https://openrouter.ai/keys). Bitta token bilan ko'p modellar |
| Ollama | Token kerak emas, model [o'z kompyuteringizda](https://ollama.com/download) ishlaydi. Kuchli kompyuter kerak |
| O'z serveringiz | Manzil va tokenni server egasidan so'rang |

## Har kungi ishlatish

1. Mikrofon tugmasini bosing va gapiring. Tartibli gapirish shart emas, masalani o'z so'zingiz bilan tushuntiring.
2. Tugatgach, tugmani yana bosing. Nima bo'layotgani bosqichma-bosqich ko'rinadi.
3. Natijani o'qing va **Hujjatga qo'yish**ni bosing. Matn kursor turgan joyga tushadi.

**Nima yozilsin** ro'yxatida uch xil natija bor:

- **Masala bayoni:** kontekst, maqsad, talablar va ochiq savollarga ajratilgan matn.
- **Tayyor matn:** gaplaringizdan yig'ilgan ravon matn.
- **Faqat tozalangan nutq:** o'z so'zlaringiz, faqat xatolari tuzatilgan.

Qanday matn kerakligini gapirib ham aytsa bo'ladi, masalan: «buni rahbarga qisqa xat qilib yoz».

## Ishlamasa

| Panelda nima yozilgan | Nima qilish kerak |
|---|---|
| Dastur ochiq emas | Dasturlar ro'yxatidan **Ovoz yordamchisi**ni oching. Har safar ochmaslik uchun Sozlamalarda «kompyuter yonganda o'zi ochilsin»ni belgilang |
| Panel ulanmadi | ONLYOFFICE'ni yopib, qayta oching |
| Ovoz eshitilmadi | Tizim sozlamalarida to'g'ri mikrofon tanlangani va ovozi o'chirilmaganini tekshiring |
| Mikrofonga ruxsat yo'q | macOS: System Settings → Privacy & Security → Microphone. Windows: Settings → Privacy & security → Microphone, «desktop apps» ham yoqilgan bo'lsin |
| Model tokenni qabul qilmadi | Tokenni qaytadan nusxalab qo'ying |
| Chegara yoki mablag' tugagan | Birozdan keyin urinib ko'ring yoki xizmat hisobingizni tekshiring |

Panel ONLYOFFICE'da umuman ko'rinmasa, avval ONLYOFFICE'ni bir marta oching, keyin «Ovoz yordamchisi»ni yopib qayta oching, so'ng ONLYOFFICE'ni qayta oching. Shunda ham chiqmasa, [bizga yozing](https://github.com/Bekkodag/onlyoffice-voice-assistant/issues).

### Nega tizim ogohlantiryapti?

Windows va macOS pullik sertifikat bilan imzolanmagan har qanday dastur haqida ogohlantiradi. Bu dastur bepul va hozircha imzolanmagan. Kodi ochiq, o'rnatish fayllarini GitHub shu koddan o'zi yig'adi. Faylni faqat shu sahifadan yuklab oling.

## Maxfiylik

- Ovozingiz kompyuteringizning o'zida matnga aylantiriladi. AI xizmatiga faqat matn boradi: aytganlaringiz va, agar belgilagan bo'lsangiz, hujjatda tanlangan matn.
- Sozlamalarda serverdagi STT modeli tanlansa, ovoz yozuvi ham o'sha serverga yuboriladi.
- Token kompyuteringizda, ONLYOFFICE sozlamalari ichida shifrlanmasdan saqlanadi.

## Bilib qo'ying

- Nutqni tanish o'zbek tili uchun mo'ljallangan. 100 ta sinov yozuvida so'zlarning 10,6 foizi xato chiqqan, jonli nutqda ko'proq bo'lishi mumkin. Ko'p xatolarni AI kontekstdan tuzatadi, lekin ism va raqamlarni tekshiring.
- Kerak: 2 GB bo'sh xotira, 1 GB disk. macOS uchun 13.3 yoki yangisi, Windows va Linux uchun 64-bitli Intel yoki AMD protsessor (taxminan 2014-yildan yangi).
- Matnga aylantirish Apple M seriyali Mac'da bir necha soniya oladi. Oddiy Windows yoki Linux kompyuterda gapirgan vaqtingizdan ham uzoqroq ketishi mumkin.
- Bitta yozuv 15 daqiqagacha.

## O'chirish

- **Windows:** Settings → Apps → Ovoz yordamchisi → Uninstall.
- **macOS:** Sozlamalarda «o'zi ochilsin»ni o'chiring, menyu satridagi mikrofon belgisidan **Chiqish**ni bosing va dasturni Applications'dan o'chiring.
- **Linux:** `sudo apt remove ovozli-yordamchi`.

Panelni ONLYOFFICE'dagi Plugin Manager orqali o'chirasiz.

## Dasturchilar uchun

Tuzilishi, yig'ish va sinash: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). O'zgarishlar: [CHANGELOG.md](CHANGELOG.md).

Litsenziya: [GNU AGPL v3](LICENSE). `plugin/vendor/` dagi ONLYOFFICE plagin SDK © Ascensio System SIA, AGPL v3. Nutqni [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT) va [rubaiSTT v2](https://huggingface.co/islomov/rubaistt_v2_medium) (Apache-2.0) taniydi.
