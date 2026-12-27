# Flight Simulator Tajikistan — Version 2.00

Симулятори парвоз дар Тоҷикистон (Babylon.js + Capacitor) барои Android ва iPhone.

## Гирифтани APK ва IPA
1. GitHub → **Actions** → **Build APK and IPA** → охирин иҷрои сабз.
2. Поён, дар **Artifacts**: `FlightSimTajikistan-apk` ва `FlightSimTajikistan-ipa` (ҳар кадом .zip аст — аввал кушоед).

Сохтан ҳангоми push ба `main` ё `build-app` худаш оғоз мешавад, ё бо тугмаи **Run workflow**.

## Насб
- **Android:** APK-и 1.00-ро аввал нест кунед (имзояш дигар аст; захираи бозӣ низ нест мешавад), баъд APK-ро насб кунед ва насб аз манбаи ношиносро иҷозат диҳед.
- **iPhone:** IPA **бе имзо** аст. Онро бо Sideloadly ё AltStore ва Apple ID-и худ насб кунед. Бо Apple ID-и ройгон имзо 7 рӯз эътибор дорад.

## Сохтан дар компютери худ
Лозим: Node.js 22.

Android (JDK 21 ва Android SDK):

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
2.00 (Android versionCode 200, iOS build 200). ID-и барнома: `tj.mansurair.flightsim`.

## Мултиплеер
Танҳо бо сервери худ кор мекунад (`node server/server.js`, баъд `http://<IP>:8080`). Бе сервер бозӣ «офлайн»-ро нишон медиҳад.

## Маҳдудиятҳо
- Дар телефони воқеӣ санҷида нашудааст (суръат ва садо номаълуманд).
- Моделҳо бо код сохта шудаанд; нишон ва рангубори ширкатҳо хаёлӣ.
- Координатаҳо тақрибӣ; минтақаҳои фуруди Вахш ва Норак хаёлӣ. Барои парвози воқеӣ истифода набаред.
