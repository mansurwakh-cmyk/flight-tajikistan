# Сервери бозӣ (4.1.9)

Ҳисобҳо (меҳмон, Google, пароль), Player ID, захираи абрӣ, пул ва харидҳо, мултиплеер, дӯстон, чат, панели админ,
статистика ва хатогиҳо. Бе ягон вобастагӣ: танҳо **Node.js 22.13 ё навтар** (SQLite дар дохили Node).

    node server/server.js                  # PORT=8080, DATA_DIR=server/data

Санҷиш: `node tests/server.test.js`. Нақшаи база: `server/schema.sql`.

## 0. Роҳи осонтарин: Render (аз телефон ҳам мешавад)
Дар репозиторий `render.yaml` ҳаст.
1. render.com → бо GitHub ворид шавед.
2. **New → Blueprint** → репозиторийи `flight-tajikistan`, branch `build-app`.
3. `GOOGLE_CLIENT_IDS`-ро пур кунед (банди 2; агар ҳоло надоред, баъд илова кунед).
4. Пас аз сохтан суроғаи `https://….onrender.com` пайдо мешавад. Онро дар бозӣ: **ПРОФИЛ → суроғаи сервер** нависед.

Ин пулакӣ аст: хурдтарин нақшаи пулакӣ ва диски 1 GB (нархи ҷориро дар render.com/pricing бинед). Нақшаи ройгон диски доимӣ
надорад, ҳисобҳо нест мешаванд.

## 1. Гузоштан дар интернет
Android ва iPhone танҳо ба **HTTPS** пайваст мешаванд. Сервер ҳар ҷое кор мекунад, ки Node ё Docker дорад ва HTTPS медиҳад
(масалан Render, Railway, Fly.io ё VPS бо Caddy).

    docker build -t fst-server -f server/Dockerfile .
    docker run -d -p 8080:8080 -v fst-data:/data -e TRUST_PROXY=1 -e GOOGLE_CLIENT_IDS=xxxx.apps.googleusercontent.com fst-server

- `DATA_DIR` бояд диски доимӣ бошад, вагарна ҳисобҳо ҳангоми аз нав оғоз нест мешаванд.
- `TRUST_PROXY=1` танҳо вақте ки пеши сервер прокси (HTTPS) меистад.
- Файли базаро дар `DATA_DIR` мунтазам нусхабардорӣ кунед.

## 2. Воридшавӣ бо Google
1. console.cloud.google.com → лоиҳаи нав.
2. **APIs & Services → OAuth consent screen**: ном, почтаи дастгирӣ, навъи External, нашр кунед.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
4. **Authorized JavaScript origins**: суроғаи сервери шумо, масалан `https://game.example.com`.
5. Client ID-ро ба сервер диҳед: `GOOGLE_CLIENT_IDS=<client id>`. Client secret лозим нест.

Бозӣ браузерро мекушояд, шумо бо Google ворид мешавед ва рақами 6-рақамаро тасдиқ мекунед.

## 3. Панели админ
Суроға: `https://<сервер>/admin/`. Super Admin — ҳисоби Google `mansurwakh@gmail.com`
(дигар кардан: `SUPER_ADMIN_EMAIL`). Нақшро танҳо сервер, пас аз санҷиши имзои Google, медиҳад.
Барои амалҳои ҳассос тасдиқи навбатии Google (на кӯҳнатар аз 10 дақиқа) талаб мешавад.

## Танзимоти дигар
`MAX_CLIENTS` (200), `MAX_PER_IP` (12), `SIGNIN_LIMIT` (20), `GOOGLE_WEB_CLIENT_ID`, `TZ_OFFSET_MINUTES` (300 = Душанбе),
`TLS_CERT` ва `TLS_KEY` (агар прокси набошад).

## Бехатарӣ ва маҳдудиятҳо
- Паролҳо бо scrypt, токенҳо танҳо ҳамчун hash нигоҳ дошта мешаванд. Пароли Google ба сервер намерасад.
- Пул ва харидҳоро сервер месанҷад. Физика дар телефон ҳисоб мешавад, бинобар ин ҳисоботи парвоз танҳо аз рӯи имконпазирӣ санҷида мешавад.
- Пешрафти якуми дастгоҳ (пеш аз сервер) як бор қабул карда мешавад, бо маҳдудият ва бо нишони «аз дастгоҳ гирифта шуда».
