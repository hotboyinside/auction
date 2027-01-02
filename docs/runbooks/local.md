# Локальный запуск

Нужны Docker с Compose, Node.js 24 LTS и pnpm 12.18.0. Из корня репозитория запусти:

~~~sh
pnpm install --frozen-lockfile
docker compose up --build -d --wait
~~~

Открой http://127.0.0.1:8080. Корневой Compose предназначен для локального Foundation, использует тестовые данные и значения по умолчанию. Staging и платный запуск используют собственные настройки. Next.js читает тестовый лот из «Аукционов». Чтобы изменить снимок и увидеть обновление без перезагрузки, выполни:

~~~sh
docker compose run --rm --no-deps --entrypoint psql fixture -X -f /fixtures/advance.sql
~~~

Compose сначала запускает PostgreSQL, затем отдельный процесс миграций, затем тестовую фикстуру и приложения. В миграциях участвуют владельцы схем. Fastify подключается к своей БД ограниченной ролью. Повторный запуск миграций безопасен, изменение применённого файла приводит к ошибке проверки его хеша.

Миграция `015` сохраняет старое поле `lot_withdrawals.public_reason` и добавляет `public_reason_code`. Сначала применяем миграции, затем запускаем новый сервис. При откате приложения оставляем БД на новой версии. Триггер синхронизирует поля при записи обеими версиями. Комментарий редактора `reason` остаётся закрытым. Когда все экземпляры перейдут на коды и возможность отката к прежнему сервису больше не нужна, отдельной миграцией удалим триггер, его функцию и старое поле. Применённые SQL-файлы сохраняем без изменений.

~~~sh
pnpm db:migrate
pnpm lint
pnpm format:check
pnpm typecheck
pnpm check:contract
pnpm test:unit
pnpm exec playwright install chromium
pnpm test:system
~~~

Команда `pnpm test:system` последовательно запускает интеграционные и браузерные проверки на одном временном HTTPS-стенде. Для отдельных наборов есть `pnpm test:integration` и `pnpm test:e2e`. Для запуска нужны Docker Compose, sh и OpenSSL с поддержкой `-addext`. Для браузерных тестов нужен Chromium от Playwright.

Каждый вызов [скрипта](../../tests/run-system.sh) создаёт отдельный Compose-проект со свободными портами, сертификатом и собственными томами. Интеграционные тесты включают RabbitMQ, Mailpit и SeaweedFS. По завершении, в том числе при ошибке теста, скрипт убирает тестовый проект с томами. Локальный стенд можно оставить включённым. Лимит выдачи OTP сохраняется, счётчики предыдущего прогона остаются в пределах его БД.

Для тестов профиля продавца, загрузок и заявок [фикстура покупателя](../../tests/integration/fixtures/buyer-identity.mjs) создаёт одноразовый код в отдельной области учёта и подтверждает его штатным сервисом сессий. Письмо не отправляется, общий лимит IP стенда не расходуется. Проверки самого входа, доставки писем и браузерные сценарии используют публичный маршрут с обычными лимитами.

Для проверки конкретного файла на уже запущенном стенде используйте команды `pnpm exec node` из разделов ниже. Такие проверки используют данные и лимиты этого стенда. Локальные настройки приведены в `.env.example`.

Для разработки без контейнеров приложений используй pnpm dev. Главная Next.js слушает порт 3000, «Аукционы» — 3001, «Сделки» — 3002. Для готовности бэкендов требуется настройка AUCTIONS_DATABASE_URL и DEALS_DATABASE_URL; проверка жизнеспособности работает и без базы. Тестовый снимок и сквозной SSE доступны в полном контуре выше.

~~~sh
docker compose ps
docker compose logs migrate fixture auctions deals web nginx rabbitmq mail-worker mailpit
docker compose down
~~~

Обычный `docker compose down` сохраняет именованные тома.

## Storybook

Каталог компонентов работает отдельно от Next.js, Docker и API. Для запуска из корня достаточно Node.js 24 LTS и pnpm 12.18.0.

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @auction/api-client build
pnpm --filter @auction/web storybook
~~~

Открой [Foundations → Surfaces → Preview](http://127.0.0.1:6006/?path=/story/foundations-surfaces--preview). На панели нажми на кисточку, переключись между темами «Светлая» и «Тёмная», выбери ширину 320, 390 или 1440 px. Проверь диалог клавиатурой. После Escape фокус возвращается на кнопку открытия. Для остановки каталога нажми Ctrl+C.

В [Scenarios → PrepareToBid](http://127.0.0.1:6006/?path=/story/scenarios-preparetobid--default) введи тестовый email и код с экрана, выбери Иваново и пункт выдачи, подтверди сумму. Отдельные состояния форм, схемы ПВЗ и итоговой суммы находятся в группе **Participation**. Все данные локальные. Подтверждение условий завершает демонстрацию без отправки ставки.

Базовые элементы находятся в группе **Components**. Открой [Button](http://127.0.0.1:6006/?path=/story/components-button--default), [Input с ошибкой](http://127.0.0.1:6006/?path=/story/components-input--error), [Dialog](http://127.0.0.1:6006/?path=/story/components-dialog--open) и [Money](http://127.0.0.1:6006/?path=/story/components-money--kopecks).

В группе **Catalog** открой [сетку аукциона](http://127.0.0.1:6006/?path=/story/catalog-cataloggrid--default), [очередь лотов](http://127.0.0.1:6006/?path=/story/catalog-lotqueue--active) и [напоминание для гостя](http://127.0.0.1:6006/?path=/story/catalog-reminder--guest-lot). В [Scenarios → BrowseLot](http://127.0.0.1:6006/?path=/story/scenarios-browselot--default) переключай фото, добавь лот в избранное и вернись к карточке. Данные демонстрационные, действия не отправляют запросов и писем.

В группе **Seller** проверь [смену города профиля](http://127.0.0.1:6006/?path=/story/seller-sellerprofile--city-only), [исправление фото](http://127.0.0.1:6006/?path=/story/seller-listingphotos--correct-photo), [изменение доставки](http://127.0.0.1:6006/?path=/story/seller-listingform--delivery-review), [ввод трека](http://127.0.0.1:6006/?path=/story/seller-shipmentform--enter-tracking) и [сверку выплаты](http://127.0.0.1:6006/?path=/story/seller-payoutbreakdown--reconciling). Выбор файла добавляет демонстрационное фото. Сумма комиссии в примерах условная.

<a id="editor-stories"></a>

В группе **Editor** проверь [вещь с недоступным направлением](http://127.0.0.1:6006/?path=/story/editor-reviewqueue--removed-destination), [настройки черновика](http://127.0.0.1:6006/?path=/story/editor-auctionsettings--default) и [перестановку лотов](http://127.0.0.1:6006/?path=/story/editor-auctionbuilder--default). Время вводится в UTC, рядом показано время в часовом поясе аукциона. Для перестановки перейди к кнопкам перемещения клавишей Tab и нажми Enter.

Если [фото не загружается](http://127.0.0.1:6006/?path=/story/editor-reviewqueue--photo-load-failed), можно повторить загрузку или вернуть заявку продавцу. При [смене условий во время проверки](http://127.0.0.1:6006/?path=/story/editor-auctionbuilder--terms-changed-again) диалог закрывается. Для сохранения проверь новую версию. В [претензии с материалами](http://127.0.0.1:6006/?path=/story/editor-casereview--evidence) открой фото покупателя и прочитай ответ продавца. У [нескольких сверок одной операции](http://127.0.0.1:6006/?path=/story/editor-reconciliationpanel--multiple-results) показан результат каждого запроса.

В [приостановленных торгах](http://127.0.0.1:6006/?path=/story/editor-livecontrols--unknown-resume) объявление времени и возобновление торгов выполняются отдельно. В [ручной сверке](http://127.0.0.1:6006/?path=/story/editor-reconciliationpanel--select-operation) проверь выбранную операцию, в [претензии](http://127.0.0.1:6006/?path=/story/editor-casereview--claim) — полную сумму возврата с доставкой. Истории используют демонстрационные данные без запросов к сервисам.

Статическая сборка и проверки запускаются без сервера каталога. Установи Chromium один раз и повтори установку при смене версии Playwright.

~~~sh
pnpm exec playwright install chromium
pnpm --filter @auction/web build-storybook
pnpm --filter @auction/web test:stories
~~~

Сборка попадает в `apps/web/storybook-static/`. Тесты запускают истории `apps/web/src/components/**/*.stories.tsx` в обеих темах. При ошибке в `play` или нарушении доступности проверка CI завершается с ошибкой. Отдельно проверь сборку Next.js вместе с локальными пакетами командой `pnpm --filter @auction/web... build`.

## Публичный каталог

Публичные маршруты, включая категории, регистрируются при подключении к PostgreSQL. Вход по email и почтовый обработчик для чтения не нужны. В Compose уже есть отдельный локальный ключ подписи курсоров. При локальном запуске вне Compose без переменной `AUCTIONS_CATALOG_CURSOR_SECRET` сервис генерирует временный ключ. После перезапуска начни листать с первой страницы.

Для production перед запуском укажи `AUCTIONS_CATALOG_CURSOR_SECRET` в хранилище секретов. Используй отдельное случайное значение из 32 или более символов Base64URL, одинаковое на всех репликах. При переходе со старого ключа и при ротации ранее выданные курсоры перестают действовать. Ключ сессий менять не нужно.

После `docker compose up --build -d --wait` открой [список аукционов](http://127.0.0.1:8080/api/v1/auctions). Сессия не нужна. На чистом стенде список пуст. Тестовый лот главной страницы относится к отдельной фикстуре SSE.

После [публикации](#публикация-аукциона) задай `auctionId` из списка событий и `lotId` из очереди лотов.

~~~sh
base=http://127.0.0.1:8080/api/v1
curl -fsS "$base/auctions?limit=5"
auctionId=... # id события из data
curl -fsS "$base/auctions/$auctionId"
curl -fsS "$base/auctions/$auctionId/lots"
lotId=... # id лота из data
curl -fsS "$base/lots/$lotId"
~~~

В `photoUrls` приходят пути от корня сайта. Для локального просмотра добавь перед путём `http://127.0.0.1:8080`. Маршруты веб-страниц из `publicUrl` появятся в WEB-004. Для проверки полного сценария публикации и чтения без подготовки данных запусти `pnpm test:integration`. Временные записи удаляются вместе с тестовым стендом.

## Доставка до ПВЗ

Миграция `016` добавляет пункты выдачи и персональные котировки. Локальная фикстура создаёт два тестовых ПВЗ в Москве и один в Казани. Реальный перевозчик пока не подключён. После запуска Compose можно сразу открыть [справочник городов](http://127.0.0.1:8080/api/v1/shipping-cities). Для просмотра ПВЗ возьми `base` и `lotId` из [проверки каталога](#публичный-каталог).

~~~sh
curl -fsS "$base/shipping-cities"
cityId=60000000-0000-4000-8000-000000000001
curl -fsS "$base/lots/$lotId/delivery-options?cityId=$cityId"
~~~

В примере выбран город Москва. Если маршрут не указан в лоте, получишь пустую страницу. Для [персональной котировки](../api-contract.md#выбор-доставки) нужен вход по HTTPS. Тариф и срок заданы для города назначения и одинаковы у всех его ПВЗ.

<a id="bids"></a>

## Проверка ставок

Перед запуском новой версии `auctions` примени миграции по `021` включительно через `pnpm db:migrate` или штатный сервис `migrate` в Compose. При обновлении существующей базы проверь старые отметки под ролью владельца.

```sql
SELECT id, bidder_blocked_at FROM auctions.accounts WHERE bidder_blocked_at IS NOT NULL;
```

Старое поле сохранено для сверки и больше не влияет на ставки. В нём нет идентификатора лота, поэтому миграция не переносит отметки автоматически. Если запрос вернул строки, до открытия торгов сверь каждую с решением редактора и восстанови только подтверждённые ограничения в `auctions.lot_bidder_restrictions`. До RT-006 тесты имитируют команды редактора через владельца тестовой базы.

Запусти `pnpm test:integration` из корня. В отдельном Compose-проекте [тест](../../tests/integration/concurrent-bids.test.ts) публикует лот, создаёт две сессии и запрашивает котировки. Для точного управления временем в тестах ставок [фикстура](../../tests/bid-fixture.ts) открывает лот в БД. [Тесты планировщика](../../tests/integration/settlement.test.ts) проверяют автоматические переходы отдельно. Публичного маршрута для принудительного открытия нет. Главная страница Next.js по-прежнему показывает отдельную демонстрацию.

Через HTTPS два покупателя одновременно выполняют `PUT /api/v1/lots/{lotId}/bid-requests/{bidRequestId}`. У каждого свой UUID. Сервер сохраняет два решения с HTTP 201, одно `accepted` и одно `rejected` с причиной `PRICE_CHANGED`. Только принятая ставка фиксирует ПВЗ. Автор может прочитать решение по тому же URL через GET или повторить PUT с тем же телом и получить 200. [Проверка SSE](../../tests/integration/foundation.test.ts) сверяет анонимное обновление со снимком и карточкой лота.

<a id="settlement"></a>

## Автоматические торги

При обновлении стенда миграция `021-settlement.sql` ставит задания для ранее запланированных аукционов и открытых лотов. Перед запуском проверь их даты. Исполнитель обработает просроченные задания сразу после старта. В Compose он запускается вместе с сервисом `auctions`. При самостоятельном запуске нужен тот же профиль с БД и авторизацией, что и для приёма ставок.

После [публикации](#публикация-аукциона) укажи ID аукциона и открой поток до `startsAt`. В другом терминале можно проверить конкретный лот после закрытия.

~~~sh
base=http://127.0.0.1:8080/api/v1
auctionId=... # ID аукциона
lotId=... # ID лота
curl -N "$base/auctions/$auctionId/stream"
curl -fsS "$base/lots/$lotId"
~~~

В первом снимке перед стартом ожидается `scheduled`. При открытии статус сменится на `live`, появится `activeLot`. Время отсчитывается от фактического открытия. После последнего лота проверь `completed`, `activeLot: null` и `lastSettledLot`. У каждого закрытого лота есть собственный `live.outcome` в карточке. Для продажи ожидается одна запись `lot.won` в outbox с ID итога. После публикации события проверь [создание заказа](#orders).

В очереди `auctions.settlement_jobs` пустой `lot_id` означает старт. Для открытого лота `due_at` задаёт время следующей проверки. После продления оно может быть раньше `lots.ends_at`. При отсутствии работы опрос идёт каждые 250 мс. При сбое очередная попытка для этого задания откладывается на 2 секунды. При повторяющихся ошибках проверь `docker compose logs auctions` по ID аукциона. После восстановления БД или перезапуска сервис продолжит работу с сохранёнными заданиями. При перезапуске контейнера проверяй доступность HTTP через Nginx, пока он повторно разрешает адрес сервиса.

<a id="participation"></a>

## Личное участие

В [HTTPS-сессии](#проверка-сессии-по-https) покупателя открой `GET /api/v1/lots/{lotId}/participation` для опубликованного лота. Повтори после ставки и после нового входа с тем же email. Сверь `latestBidRequestId` с последним сохранённым решением и `lockedDelivery` с первой принятой ставкой. [Интеграционный тест](../../tests/integration/participation.test.ts) выполняет этот сценарий и проверяет, что ID заказа получает только победитель.

При `won` и `preparing` повтори чтение после обработки `lot.won`. При `temporarily_unavailable` проверь доступность «Сделок» и параметры подключения. В Compose они уже заданы. Вне Compose задай `AUCTIONS_DEALS_ORIGIN` без пути и `AUCTIONS_ORDER_LOOKUP_TOKEN` со значением `DEALS_ORDER_LOOKUP_TOKEN`. Для production обязателен HTTPS. В локальном режиме без обоих параметров видны победа и срок, проверка заказа недоступна.

<a id="orders"></a>

## Заказ после победы

Для автоматической проверки запусти `pnpm test:integration`. [Сценарий заказов](../../tests/integration/orders.test.ts) публикует два лота, делает ставки, закрывает торги, повторяет публикацию первой победы и проверяет покупки, продажи, доступ редактора и запись контакта через HTTPS. Для ручной проверки нужна действующая сессия на [HTTPS-стенде](#проверка-сессии-по-https).

- Покупатель открывает `GET /api/v1/me/orders?perspective=buyer`, продавец открывает `GET /api/v1/me/orders?perspective=seller`. Сразу после победы запись может ещё находиться в очереди. Сверяй `lotId` и `auctionId`.
- `GET /api/v1/orders/{orderId}` возвращает версию в ETag. Для нового заказа ожидаются `awaiting_payment`, `unpaid`, срок через 72 часа от `finalizedAt` и итог с доставкой. Создание попытки через HTTP входит в [PAY-004](../tasks/payments.md#pay-004).
- Покупатель отправляет `PUT /api/v1/orders/{orderId}/fulfillment-contact` с JSON `{"recipientName":"Анна","recipientPhone":null}`, актуальным `If-Match`, новым UUID в `Idempotency-Key`, исходным Origin и `X-CSRF-Token`. При потере ответа повторяет тот же запрос. Продавец до оплаты не видит контакт и ПВЗ.

В Compose параметры подключения уже заданы. Для запуска «Сделок» вне Compose требуются `DEALS_DATABASE_URL`, `DEALS_AUCTIONS_ORIGIN`, `DEALS_RABBIT_URL` и три разных секрета Base64URL длиной от 32 символов для `DEALS_AUCTIONS_AUTH_TOKEN`, `DEALS_ORDER_LOOKUP_TOKEN` и `DEALS_CURSOR_SECRET`. Первый совпадает с `AUCTIONS_DEALS_AUTH_TOKEN` на стороне «Аукционов». В production используй HTTPS и AMQPS. Токен lookup предназначен для межсервисного доступа. Nginx закрывает `/internal/`.

<a id="fake-payments"></a>

### Платёжный имитатор

Запусти `pnpm test:unit` или после сборки общих пакетов `node --import tsx --test tests/unit/fake-payments.test.ts`. [Тесты](../../tests/unit/fake-payments.test.ts) сами устанавливают и восстанавливают профиль. Создать имитатор можно только при явном `NODE_ENV=test` или `NODE_ENV=development`.

`createFakePayments()` возвращает адаптер `provider` и управление сценарием для теста. Каждый экземпляр хранит свой журнал в памяти. Ссылка на `checkout.example.test` демонстрационная, срок её действия — 10 минут. Проверку срока заказа `payBy` при выдаче ссылки выполняет сервис «Сделки» в PAY-004.

- При `scenarioFor: () => 'lost_response'` первая команда возвращает `unknown`. Запрос `provider.lookup(operationId)` показывает успешный результат, повтор с тем же ID и параметрами возвращает ту же операцию.
- Для отложенного ответа вызови `settle(operationId, 'succeeded')` после запуска операции. Через `webhook(operationId)` можно получить повторное уведомление с тем же идентификатором события и проверить его через `provider.verifyWebhook`.
- Возврат включает всю сумму оплаты с доставкой. Тесты проверяют конкуренцию возврата с выплатой и расхождение суммы подтверждения.

Возможности имитатора не подтверждают условия реального провайдера.

## Гостевой контекст и запрос кода

Открытие витрины по адресу `http://127.0.0.1:8080` выдаёт подписанную cookie браузера. Запрос кода требует эту cookie, точный публичный `Origin` и UUID в `Idempotency-Key`. Compose берёт origin из `AUCTION_WEB_PORT` и использует локальный секрет по умолчанию. За пределами локального профиля задайте `AUCTIONS_WEB_ORIGIN` и случайный `AUCTIONS_AUTH_SECRET` из хранилища секретов. В режиме production origin должен использовать HTTPS. HTTP-сервис располагается за доверенным прокси, который заменяет `X-Forwarded-For` адресом клиента.

### Проверка сессии по HTTPS

Для ручной проверки входа на долгоживущем стенде используйте отдельный проект Compose и свободные порты. Локальный сертификат действителен сутки и хранится во временной папке. Тест браузера принимает этот сертификат только в своём контексте.

~~~sh
export COMPOSE_PROJECT_NAME=auction-auth-local AUCTION_WEB_PORT=18088 AUCTION_WEB_TLS_PORT=18443 AUCTION_MAIL_PORT=18025 AUCTION_STORAGE_PORT=18333
export AUCTION_LOCAL_TLS_DIR="$(mktemp -d /tmp/auction-local-tls.XXXXXX)"
export COMPOSE_FILE=compose.yaml:compose.local-tls.yaml
export AUCTION_TEST_ORIGIN="https://127.0.0.1:$AUCTION_WEB_TLS_PORT"
export AUCTION_TEST_TLS_ORIGIN="$AUCTION_TEST_ORIGIN"
export AUCTION_TEST_MAIL_ORIGIN="http://127.0.0.1:$AUCTION_MAIL_PORT"
export NODE_EXTRA_CA_CERTS="$AUCTION_LOCAL_TLS_DIR/cert.pem"

openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 \
  -keyout "$AUCTION_LOCAL_TLS_DIR/key.pem" -out "$AUCTION_LOCAL_TLS_DIR/cert.pem"
cat > "$AUCTION_LOCAL_TLS_DIR/listen.conf" <<'EOF'
listen 8443 ssl;
ssl_certificate /etc/nginx/auction-local-tls/cert.pem;
ssl_certificate_key /etc/nginx/auction-local-tls/key.pem;
EOF

docker compose up --build -d --wait
AUCTION_TEST_MAIL=1 pnpm exec node --import tsx --test tests/integration/mail-delivery.test.ts
pnpm exec node --import tsx --test tests/e2e/otp-session.test.ts
~~~

Проверки сессии читают код из тестовой БД. Браузерный сценарий при заданном `AUCTION_TEST_TLS_ORIGIN` проверяет выдачу обеих cookie, обновление после удаления cookie доступа и выход с одной refresh cookie. GitHub Actions запускает этот сценарий на локальном HTTPS. Сетевой клиент браузера автоматически обновляет сессию для `GET /api/v1/me/session`. Для других защищённых операций передавайте `requiresSession: true` в параметрах `request`.

## Доступ редактора и проверка сессии между сервисами

Локальный имитатор IdP подписывает одноразовое подтверждение личности. «Аукционы» выдают сессию редактора, если подпись действительна, MFA подтверждена и email есть в списке активных приглашений. Повтор подтверждения отклоняется. Покупательский OTP для того же email даёт сессию покупателя. Роль продавца появляется после записи одобрения на аккаунте. Отзыв приглашения убирает полномочия редактора из уже выданной сессии.

Для ручной локальной проверки добавьте приглашение через роль владельца БД и получите cookie на запущенном стенде.

~~~sh
docker compose exec -T postgres sh -ec 'PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD" exec psql -w -X -h 127.0.0.1 -U auctions_owner -d auctions -v ON_ERROR_STOP=1' <<'SQL'
INSERT INTO auctions.editor_invitations (id, email)
VALUES (gen_random_uuid(), 'editor@example.test')
ON CONFLICT (email) WHERE revoked_at IS NULL DO NOTHING;
SQL
docker compose exec -T auctions node infra/identity/local-editor.mjs editor@example.test
~~~

«Сделки» проверяют сессию запросом `POST /internal/auth/session/introspect` с собственным Bearer-токеном, cookie пользователя и намерением `read` или `write`. Для записи «Аукционы» также сверяют Origin и CSRF. В ответе только ID аккаунта, роли и признак MFA. Владелец ресурса применяет эти данные для проверки роли и принадлежности записи. Ошибка межсервисного запроса закрывает доступ. Nginx оставляет внутренние маршруты в сети Compose.

Для локального запуска `AUCTION_DEALS_AUTH_TOKEN` настраивает общий секрет между сервисами. Оба сервиса проверяют, что токен содержит минимум 32 символа из алфавита Base64URL. При несовпадении токенов внутренний код `SERVICE_AUTH_FAILED` преобразуется в `503 SERVICE_UNAVAILABLE` для клиента «Сделок». При развёртывании используйте отдельный секрет из хранилища и внутренний HTTPS. Локальный имитатор включается только вместе с фикстурами, которые запрещены в production. Боевой IdP выбирается перед пилотом. [BACK-003](../tasks/backend.md#back-003) · [G-IDP](../implementation-plan.md#g-idp)

## Профиль продавца

На локальном HTTPS-стенде владелец входит по коду из письма и подаёт профиль через `PUT /api/v1/me/seller-profile`. Фикстура добавляет Москву (`60000000-0000-4000-8000-000000000001`) и Казань (`60000000-0000-4000-8000-000000000002`) для поля `shippingCityId`. Публичный справочник городов относится к [BACK-009](../tasks/backend.md#back-009).

Очередь читается через `GET /api/v1/editor/seller-profiles?status=pending_review` с сессией редактора. При изменении существующего профиля или вынесении решения передайте `If-Match` из предыдущего чтения ресурса. Для обеих операций нужны `X-CSRF-Token`, `Origin` стенда и UUID в `Idempotency-Key`. Точный повтор использует исходные тело и ключ.

Проверка через Nginx и PostgreSQL. Укажите адрес своего HTTPS-стенда и путь к сертификату из инструкции выше.

~~~sh
pnpm exec node --import tsx --test tests/integration/seller-profile.test.ts
~~~

## S3-хранилище для фото и вложений

Общий `compose.yaml` запускает SeaweedFS с именованным томом и одноразовый контейнер `storage-init`. Он проверяет готовность S3, создаёт бакеты и добавляет синтетические файлы. Запуск только хранилища и его проверок:

~~~sh
docker compose up -d --wait storage
docker compose run --rm --no-deps storage-init
AUCTION_TEST_STORAGE=1 pnpm exec node --import tsx --test tests/integration/storage-acl.test.ts
~~~

AWS CLI в этом профиле обращается к локальному SeaweedFS. Аккаунт AWS и доступ к Amazon S3 для запуска не нужны. Docker скачивает два образа при первом запуске. Если Docker Hub недоступен, можно заранее загрузить те же образы через `docker load` или указать адреса доступного реестра в `AUCTION_STORAGE_IMAGE` и `AUCTION_STORAGE_CLI_IMAGE`.

Внутренний адрес — `http://storage:8333`, адрес для ссылок с хоста — `http://127.0.0.1:8333`. Внешний порт можно поменять через `AUCTION_STORAGE_PORT`. Внутри профиля используется path-style S3 и регион `us-east-1`. При подписании для браузера сразу используйте внешний адрес, поскольку адрес участвует в подписи.

В `auction-private` находятся тестовые черновик и файл претензии. Оба открываются по действующей подписи. Фото `/auction-public/photos/sample.png` читается анонимно, анонимная запись и просмотр списка объектов запрещены. Контейнер инициализации использует локальную учётку `bootstrap`. Приложению предназначена учётка `auctions` с правами на объекты двух бакетов. Для staging передайте сервису отдельные S3-учётные данные из хранилища секретов, внутренний адрес S3, внешний HTTPS-адрес для подписанных ссылок, регион и имена бакетов.

Повторная инициализация сохраняет существующие объекты. Обычный `down` сохраняет том.

~~~sh
docker compose restart storage
docker compose up -d --wait storage
docker compose run --rm storage-init
AUCTION_TEST_STORAGE=1 pnpm exec node --import tsx --test tests/integration/storage-acl.test.ts
~~~

[INF-005](../tasks/infrastructure.md#inf-005) · [Образ SeaweedFS 4.57](https://github.com/seaweedfs/seaweedfs/releases/tag/4.57)

### Проверка загрузки фото через API

На локальном HTTPS-стенде с хранилищем запустите:

~~~sh
AUCTION_TEST_STORAGE=1 pnpm exec node --import tsx --test tests/integration/upload-access.test.ts
~~~

Проверка создаёт продавца, одобряет его с тестовой MFA-сессии и отправляет фото через `POST /api/v1/uploads`. Клиент передаёт `purpose=listing_photo`, файл, ключ повтора и CSRF. В ответе сохраняется ID загрузки и срок привязки. Статус можно прочитать по `GET /api/v1/uploads/{uploadId}` с сессией владельца. Тест использует публичный адрес приложения из `AUCTION_TEST_ORIGIN` и локальный порт хранилища из `AUCTION_STORAGE_PORT`.

## Публикация аукциона

В локальном Compose уже заданы два разных бакета. При самостоятельном запуске сервиса с S3 укажи вместе `AUCTIONS_S3_PRIVATE_BUCKET` и `AUCTIONS_S3_PUBLIC_BUCKET`. Разреши сервису чтение и запись объектов в обоих бакетах, анонимное чтение — только в публичном.

1. В [сессии редактора](#доступ-редактора-и-проверка-сессии-между-сервисами) проверь каждую одобренную вещь через `GET /api/v1/editor/listings/{id}`. Собери пары `{id, version}` из ответов в массив `listings` в порядке показа. Через `POST /api/v1/editor/auctions` создай черновик с этим составом и будущим временем начала. Сохрани `id` аукциона и заголовок `ETag`.
2. Подтверди условия и отправь `POST /api/v1/editor/auctions/{id}/publications` с `If-Match` и телом `{"sellerTermsConfirmed":true}`. Для каждой новой команды нужны свой `Idempotency-Key`, CSRF и Origin. [Входные данные и повторы](../api-contract.md#подготовка-аукциона-и-публикация).
3. Проверь в `GET /api/v1/editor/auctions/{id}` статус `published`. В заявке продавца появятся `assignedAuctionId` и `publicLotId`. Ссылка на витрину предназначена для WEB-004. Письмо о публикации пока остаётся заданием в outbox до BACK-015.

После коммита сервис создаёт в открытом бакете WebP-копии без EXIF. Записи в `auctions.lot_photos` с пустым `published_at` ещё ждут обработки. При сбое задание снова доступно через минуту после начала попытки. Порядок лотов, доступ к фотографиям и конкурентную публикацию проверяет `pnpm test:integration` на отдельном стенде.

## Доставка кода по почте

Обычный `docker compose up` запускает RabbitMQ, почтовый воркер и Mailpit. Письма с кодом можно открыть в Mailpit по адресу `http://127.0.0.1:8025`. Порт настраивается через `AUCTION_MAIL_PORT`. Сквозная проверка доставки и подтверждения сессии входит в запуск HTTPS-стенда выше.

В production при включённом входе по email сервис «Аукционы» требует `AUCTIONS_RABBIT_URL` и `AUCTIONS_MAIL_WORKER_TOKEN` при запуске.

Compose считает почтовый воркер готовым после регистрации обоих потребителей в RabbitMQ. Если зашифрованный код не удаётся прочитать, «Аукционы» сохраняют причину `invalid_encrypted_code`, а воркер отправляет задание в карантин.

Локальные параметры составляют 10 минут для кода и 60 секунд до повторного запроса на тот же email. Лимиты на гостя, email и IP применяются в окне 15 минут. Для staging и production нужны отдельные учётные данные SMTP, TLS и общий секрет воркера и «Аукционов» в хранилище секретов. [Задача доставки](../tasks/backend.md#back-011) · [Тест доставки](../../tests/integration/mail-delivery.test.ts)

## RabbitMQ для асинхронных задач

RabbitMQ запускается вместе с приложением. Для проверки одного брокера можно поднять только его сервис.

~~~sh
docker compose up -d --wait rabbitmq
docker compose exec rabbitmq rabbitmq-diagnostics -q ping
~~~

Локальный vhost называется `auction`, адрес брокера внутри сети — `rabbitmq:5672`. Для локальных ролей используются логины `auctions`, `deals` и `mail-worker`. Пароли локальных демонстрационных ролей имеют вид `local-rabbit-<логин>`. Для staging и production нужны собственные настройки и секреты.

| Издатель | Обменник | Ключ маршрутизации | Очередь и потребитель |
|---|---|---|---|
| `auctions` | `auction.orders` | `lot.won` | `auction.orders` → `deals` |
| `deals` | `auction.money` | `payment.execute`, `payment.reconcile` | `auction.money.execute`, `auction.money.reconcile` → `deals` |
| `auctions` | `auction.email.otp` | `otp.send` | `auction.email.otp` → `mail-worker` |
| `auctions`, `deals` | `auction.email.notifications` | `notification.send` | `auction.email.notifications` → `mail-worker` |

Топология загружается из файла определений. Рабочие учётные записи могут публиковать только в свои обменники и читать свои очереди. Если потребитель отклоняет сообщение с `requeue=false`, брокер перенаправляет его в одноимённую очередь с суффиксом `.quarantine` через внутренний обменник. Издатель запрашивает подтверждение публикации и проверяет возврат сообщений без маршрута. «Аукционы» публикуют запросы на отправку OTP и события победы. «Сделки» читают очередь `auction.orders`. [Топология и ACL](../../infra/rabbitmq/definitions.json) · [Решение по доставке](../architecture.md#adr-3-rabbitmq-между-доменами-и-для-фоновых-задач)

Пакет `@auction/messaging` предоставляет `publishNext`, `handleRabbitDelivery` и `retryNext`. Доменные процессы подключают их к своим сообщениям. Если PostgreSQL недоступен и обработчик не может зафиксировать исход, владелец канала должен закрыть его и восстановить подписку с задержкой. RabbitMQ снова доставит неподтверждённое сообщение. При обработке payload передавайте в брокер ID ресурса или задания, а секреты и персональные данные храните в доменном сервисе.

Локальные параметры составляют 5 секунд на подтверждение брокера и 30 секунд на аренду записи outbox. Повтор планируется в PostgreSQL с задержкой от 1 до 30 секунд. После шести неуспешных попыток запись переходит в карантин с кодом причины. При отклонении некорректного сообщения брокером включается его очередь `.quarantine`. При штатном сбое обработчика карантин хранится в inbox.

При потере сообщения в брокере укажите ID подтверждённой строки outbox в `outbox.replay(id)`. Relay отправит тот же envelope с прежним ID. Для записи в карантине inbox сначала устраните причину сбоя, затем вызовите `inbox.replay(id)` для того же потребителя. Записи пока хранятся без автоматической очистки. Окно восстановления согласуем до пилота.

Интеграционный тест поднимает собственный Compose-проект, проверяет доставку и права и очищает его тестовый том.

~~~sh
AUCTION_TEST_RABBITMQ=1 pnpm exec node --import tsx --test tests/integration/broker-topology.test.ts
~~~

Для проверки RT-005 запусти `pnpm test:integration`. На свежем тестовом стенде скрипт временно останавливает «Сделки», чтобы проверка транспорта одна читала `auction.orders`. После проверки он запускает «Сделки» и ждёт готовности перед остальными сценариями. Рабочий Compose-проект остаётся доступен.
