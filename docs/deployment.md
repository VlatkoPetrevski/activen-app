# Деплој и домен

**Домен: `activen.app`** (купен 21.11.2026). Екстензијата `.app` бара HTTPS на сите поддомени (HSTS preload).

## Адреси

| Адреса                                                  | Намена                                                |
| ------------------------------------------------------- | ----------------------------------------------------- |
| `https://activen.app`                                   | web апликација (PWA)                                  |
| `https://api.activen.app`                               | REST API (`/v1`, `/docs`, `/.well-known/jwks.json`)   |
| `https://admin.activen.app`                             | платформа: посебна апликација само за операторите     |
| `noreply@activen.app`                                   | автоматски мејлови: магични линкови за најава, покани |
| `info@activen.app`, `support@activen.app`, лични адреси | сандаче на тимот (посебен провајдер)                  |

## Конфигурација во продукција

```
NODE_ENV=production
PUBLIC_WEB_URL=https://activen.app
CORS_ORIGINS=https://activen.app
AUTH_ISSUER=https://api.activen.app
AUTH_SIGNING_KEY=<Ed25519 JWK, во secret manager>
GOOGLE_CLIENT_IDS=<web client id>
APPLE_CLIENT_IDS=app.activen.web
TRUST_PROXY_HOPS=1
```

- **Google OAuth:** Authorized JavaScript origin `https://activen.app`.
- **Apple (Sign in with Apple):** Services ID `app.activen.web`, домен `activen.app`, Return URL
  `https://activen.app/sign-in`.
- Тајните (`AUTH_SIGNING_KEY`, клучеви за мејл и AI) се само во secret manager на хостингот, никогаш
  во git или чат.

## Администратори на платформата (ADR-0015)

- `ADMIN_EMAILS`: е-пошта на операторите, одделени со запирка. Се внесува само во тајните на
  хостингот, а не во git.
- При старт улогата `admin` точно ја следи листата (се додава и се одзема), а при најава се
  додава веднаш.
- Таблата е **посебна апликација** на `https://admin.activen.app` (`pnpm --filter @activen/web
build:admin` → `apps/web/dist-admin`), одделно од апликацијата за спортисти и тренери. Таму нема
  најава за администратор, ниту врска до платформата. Има само збирни бројки, без лични податоци.
- `ADMIN_WEB_URL=https://admin.activen.app`: API-то ги одговара барањата за платформата само од
  тоа потекло (од друго → 404) и го додава во CORS и во потеклата за passkey. Задолжително во
  production кога има `ADMIN_EMAILS`.
- Најава само со passkey (се додава прво во ActiveN: Профил › Безбедност при најава). `WEBAUTHN_RP_ID`
  е `activen.app`, па истиот passkey важи и на `admin.activen.app`. Hosting: `noindex`, без кеш на
  API одговори, по можност и IP/Access ограничување (на пр. Cloudflare Access) пред поддоменот.

## Безбедносни заглавија на web апликацијата (ADR-0010)

API ги праќа сам (helmet). Хостингот на web апликацијата (статички датотеки) треба да ги
праќа овие:

- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com https://appleid.cdn-apple.com; connect-src 'self' https://api.activen.app https://accounts.google.com; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com https://appleid.apple.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: publickey-credentials-get=(self), publickey-credentials-create=(self), camera=(), microphone=()`

Passkeys се врзани за `activen.app` (`WEBAUTHN_RP_ID`). Не се менува по објавување, бидејќи
постојните passkeys престануваат да важат.

## DNS (кога ќе се избере хостинг)

| Запис            | Име         | Вредност                                                                    |
| ---------------- | ----------- | --------------------------------------------------------------------------- |
| A/AAAA или CNAME | `@`         | web хостинг                                                                 |
| CNAME            | `api`       | API хостинг                                                                 |
| MX               | `@`         | провајдер за сандачето на тимот (пр. Zoho Mail)                             |
| TXT (SPF)        | `@`         | `v=spf1 include:<сандаче> include:<сервис за мејлови од апликацијата> ~all` |
| TXT/CNAME (DKIM) | по упатство | еден за сандачето, еден за сервисот за мејлови од апликацијата              |
| TXT (DMARC)      | `_dmarc`    | `v=DMARC1; p=quarantine; rua=mailto:dmarc@activen.app`                      |

SPF мора да биде **еден** запис за сите испраќачи. Мејловите од апликацијата одат преку посебен
сервис (Postmark, Resend или Amazon SES), не преку сандачето на тимот.

## Polar AccessLink (поврзување на Polar Flow)

1. На **admin.polaraccesslink.com** најави се со Polar Flow сметка и креирај клиент:
   - Callback URL: `https://api.activen.app/v1/connections/polar/callback`;
   - добиваш `client_id` и `client_secret`.
2. Тајни во хостингот (никогаш во git):
   - `POLAR_CLIENT_ID`, `POLAR_CLIENT_SECRET`;
   - `ACTIVEN_TOKEN_KEY`: 32 бајти base64, за енкрипција на токените;
   - `PUBLIC_API_URL=https://api.activen.app`.
3. Webhook, еднаш по деплојот: `POST https://www.polaraccesslink.com/v3/webhooks` со Basic auth
   (client_id:client_secret) и тело
   `{"events":["EXERCISE","SLEEP","NIGHTLY_RECHARGE"],"url":"https://api.activen.app/v1/webhooks/polar"}`
   (тренинзи, сон и Nightly Recharge за утринскиот брифинг, ADR-0013).
   Polar праќа PING (API-то одговара 200) и враќа `signature_secret_key` **само еднаш**: зачувај го
   како `POLAR_WEBHOOK_SECRET`.
4. Опционално `SYNC_INTERVAL_SECONDS` (стандардно 60): колку често се повторуваат неуспешните настани.
5. Оригиналните датотеки се во `ACTIVEN_FILE_STORE_DIR` (стандардно `.data/files`). Во продукција:
   трајно складиште со backup (подоцна S3/R2).

## Е-пошта од апликацијата (најава, утрински брифинг)

- `EMAIL_TRANSPORT=smtp` и тајни во хостингот (никогаш во git):
  - `SMTP_HOST=smtp.zoho.eu` (центарот на сметката; за zoho.com: `smtp.zoho.com`), `SMTP_PORT=465`;
  - `SMTP_USER` = сандачето, `SMTP_PASSWORD` = **лозинка за апликација** од Zoho (My Account ›
    Security › App Passwords), не главната лозинка;
  - `EMAIL_FROM=ActiveN <info@activen.app>`: мора да е сандачето или негов алијас.
- SPF `include:zohomail.com` и DKIM `zmail` веќе ги покриваат овие пораки.
- Ако обемот порасне, се префрла на посебен сервис (Postmark, Resend, SES): нов `Mailer`, ист интерфејс.
- `BRIEFING_REMINDER_INTERVAL_SECONDS` (стандардно 300): колку често се бараат спортистите на кои
  им дошло времето за утринската порака.

## Пошта на тимот: Zoho Mail (поставено 21.11.2026)

- План: Zoho Mail Lite, 1 корисник (`vlatko.petrevski@activen.app`) со алијаси `info@` и `support@`, центар zoho.com.
- DNS во Cloudflare (сите „DNS only“):

| Тип | Име                | Вредност                                                     |
| --- | ------------------ | ------------------------------------------------------------ |
| MX  | `@`                | `mx.zoho.com` (10), `mx2.zoho.com` (20), `mx3.zoho.com` (50) |
| TXT | `@`                | `zoho-verification=zb42870744.zmverify.zoho.com`             |
| TXT | `@`                | `v=spf1 include:zohomail.com ~all`                           |
| TXT | `zmail._domainkey` | DKIM јавен клуч од Zoho (селектор `zmail`, вклучен)          |
| TXT | `_dmarc`           | `v=DMARC1; p=none; rua=mailto:vlatko.petrevski@activen.app`  |

- Тестирано: праќање и примање Zoho ↔ Gmail.
- Да се направи:
  - Додавање на сервисот за мејлови од апликацијата: SPF останува **еден** запис со двата include-а
    (`v=spf1 include:zohomail.com include:<сервис> ~all`), а DKIM на сервисот е посебен селектор.
  - DMARC: по неколку недели чисти извештаи, `p=none` → `p=quarantine`.
  - MTA-STS и TLS-RPT: кога ќе има веб на `activen.app`. Политиката
    `https://mta-sts.activen.app/.well-known/mta-sts.txt` може да ја сервира Cloudflare. Без неа не се
    додава `_mta-sts` записот. BIMI е опционален, по `p=quarantine`.
  - Алијаси `info@` и `support@` (додадени).

## Безбедност на доменот

- 2FA и auto-renew на сметката кај регистрарот.
- Registrar lock (заштита од трансфер) вклучен.
- API токен за DNS (ако треба автоматизација) ограничен само на зоната `activen.app` и само на DNS.
