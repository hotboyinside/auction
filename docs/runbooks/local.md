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

~~~sh
pnpm db:migrate
pnpm lint
pnpm format:check
pnpm typecheck
pnpm check:contract
pnpm test:unit
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
~~~

Интеграционный и браузерный тесты меняют локальную фикстуру. Если рабочий стенд уже запущен, для отдельного прогона задай уникальный `COMPOSE_PROJECT_NAME`, свободный `AUCTION_WEB_PORT` и совпадающий `AUCTION_TEST_ORIGIN` до запуска Compose и тестов. Запускай их последовательно. Для другого порта задай AUCTION_WEB_PORT для Compose и соответствующий AUCTION_TEST_ORIGIN для тестов. Локальные настройки приведены в .env.example. Значения для Docker Compose относятся к закрытому локальному профилю, веб-порт опубликован на loopback, PostgreSQL доступен только внутри сети Compose.

Для разработки без контейнеров приложений используй pnpm dev. Главная Next.js слушает порт 3000, «Аукционы» — 3001, «Сделки» — 3002. Для готовности бэкендов требуется настройка AUCTIONS_DATABASE_URL и DEALS_DATABASE_URL; проверка жизнеспособности работает и без базы. Тестовый снимок и сквозной SSE доступны в полном контуре выше.

~~~sh
docker compose ps
docker compose logs migrate fixture auctions deals web nginx
docker compose down
~~~

Обычный docker compose down сохраняет локальный том PostgreSQL.
