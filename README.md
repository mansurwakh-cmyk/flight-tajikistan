# Flight Simulator Tajikistan — Version 4.1.9

Симулятори парвоз дар Тоҷикистон (Babylon.js + Capacitor) барои Android ва iPhone.

## Гирифтани APK ва IPA
1. GitHub → **Actions** → **Build APK and IPA** → охирин иҷрои сабз.
2. Поён, дар **Artifacts**: `flight-apk` (дарунаш `flight.apk`) ва `flight-ipa` (дарунаш `flight.ipa`). Ҳар кадом .zip аст — аввал кушоед. Тағйироти версия: `RELEASE-NOTES.md`.

Сохтан ҳангоми push ба `main` ё `build-app` худаш оғоз мешавад, ё бо тугмаи **Run workflow**.

## Калиди имзои Android (муҳим)
APK бо калиди доимӣ имзо мешавад, ки дар репозиторий **нест**. Дар GitHub → Settings → Secrets and variables → Actions ду secret лозим:
`ANDROID_KEYSTORE_BASE64` ва `ANDROID_KEYSTORE_PASSWORD`. Файли `flight-signing.p12` ва паролро дар ҷои бехатар нигоҳ доред:
агар гум шавад, APK-и нав болои кӯҳна насб намешавад. Нақши ангушти сертификат дар `signing/android-cert.sha256` аст; сохтан бо калиди дигар қатъ мешавад.

## Насб
- **Android:** `flight.apk`-ро насб кунед ва насб аз манбаи ношиносро иҷозат диҳед. Аз 2.00 гузаштан: `RELEASE-NOTES.md`.
- **iPhone:** `flight.ipa` **бе имзо** аст. Барои имзои Apple ҳисоби Apple Developer, сертификати distribution (.p12), provisioning profile ва Team ID лозим аст; онҳо дар ин лоиҳа нестанд. Бе онҳо бо Sideloadly ё AltStore ва Apple ID-и худ насб кунед (имзои ройгон 7 рӯз).

## Сохтан дар компютери худ
Лозим: Node.js 22.13 ё навтар.

Android (JDK 21 ва Android SDK):

    ./tools/geodata.sh      # харита (osmium-tool лозим)
    npm install && npm run web
    npx cap add android && node patch.js android && npx cap sync android
    cd android && ./gradlew assembleDebug      # android/app/build/outputs/apk/debug/

iOS (танҳо дар Mac бо Xcode):

    npm install && npm run web
    npx cap add ios && node patch.js ios && npx cap sync ios
    npx cap open ios                           # дар Xcode Team-ро интихоб карда, Run

## Сохтор
    web/            худи бозӣ (index.html, css, js, img)
    art/            расмҳои аслии иконка ва экрани оғоз
    assets/         иконкаҳо ва экранҳои оғоз (python3 tools/icons.py, Pillow лозим)
    server/, tests/ сервери мултиплеер ва санҷишҳо
    patch.js        ландшафт, версия, иконка ва экрани оғоз дар лоиҳаҳои native
    tools/          скриншотҳо (workflow-и Screenshots, ҳангоми push ба preview)

## Версия
4.1.9 (Android versionCode 419, iOS build 419). ID-и барнома: `tj.mansurair.flightsim`.

## Ҳисобҳо, Google, админ ва мултиплеер
Ин ҳама сервер мехоҳад: ниг. `server/README.md`. Бе сервер бозӣ «офлайн»-ро нишон медиҳад.
Суроғаи серверро дар GitHub → Settings → Secrets and variables → Actions → **Variables** бо номи `FST_SERVER_URL` (https://…) гузоред,
ё дар бозӣ дар экрани ПРОФИЛ ворид кунед.

## Маълумоти харита
`tools/geodata.sh` OpenStreetMap (Geofabrik) ва плиткаҳои баландиро ба `web/data/` табдил медиҳад.
© OpenStreetMap contributors (ODbL) · Terrain Tiles (AWS / Mapzen: SRTM, GMTED and others).

## Маҳдудиятҳо
- Дар телефони воқеӣ санҷида нашудааст (суръат ва садо номаълуманд).
- Моделҳо бо код сохта шудаанд; нишон ва рангубори ширкатҳо хаёлӣ.
- Минтақаҳои фуруди Вахш ва Норак хаёлӣ. Барои парвози воқеӣ истифода набаред.

## Бастаҳои минтақавӣ
`tools/packs.js` бастаҳоро аз OpenStreetMap ва релефи кушод месозад. Барои нав кардан ба branch `packs-build` push кунед:
workflow `packs.yml` онҳоро ба branch `packs` мегузорад ва боз боргирӣ карда месанҷад. Санҷишҳо: `node tests/packs.test.js`,
`node tests/missions.test.js`.
