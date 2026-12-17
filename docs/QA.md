# Forest Hunter — QA и диагностика / QA and diagnostics

[README (RU)](../README.md) · [README (EN)](../README_EN.md)

Подробное руководство перенесено из README. Актуальный список тестов и параметры определяются [runner](../scripts/run-browser-qa.mjs), [workflow](../.github/workflows/validate.yml) и [картой кода](CODE_MAP.md). Описания прежних профилей и фикстур могут отличаться от текущих: сверяйте настройки перед воспроизведением.

## Quick start (EN)

Use Node.js 24, npm and Python 3. Run the following from the repository root:

```bash
node scripts/validate-structure.mjs
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install chromium
npm run test:browser
```

The runner writes logs and screenshots under `qa-output/browser/`. Use `-- --shop`, `-- --performance`, `-- --performance-input`, `-- --natural` or `-- --audio` after the npm command for focused checks. Consult the runner for the current full list of options. Automated checks are not proof of real GPU performance or a complete manual hunt.

## Диагностика

Если игра не запускается:

1. Откройте DevTools браузера через `F12`.
2. Проверьте вкладку **Console**.
3. Убедитесь, что WebGL доступен.
4. Проверьте загрузку локального src/vendor/three-r128.js и доступность резервного CDN при необходимости.
5. Попробуйте запуск через локальный HTTP-сервер вместо `file://`.
6. При низкой производительности переключите качество графики на **Низкое**.

Если Three.js не загрузился из локальной копии и резервного CDN, игра показывает отдельное сообщение об ошибке.

## Ограничения

- Игра ориентирована на ПК с клавиатурой и мышью.
- Three.js r128 включён в исходники; CDN используется как резервный вариант.
- Three.js entity lifecycle, movement execution, raycasts/effects и input остаются в `src/game/runtime.js`; AI transitions и combat timelines уже проходят через dependency-injected simulation contracts.
- Полного browser end-to-end набора пока нет; интерактивный gameplay требует отдельной runtime-проверки.
- CI проверяет HTML/JavaScript и статическую раздачу, но не заменяет реальную WebGL/gameplay-проверку на GPU.

## Проверка и CI

Workflow [`.github/workflows/validate.yml`](../.github/workflows/validate.yml) запускается при push в main, Pull Request и вручную. Он проверяет:

- синтаксис всех JavaScript-файлов;
- module structure и порядок bootstrap;
- gameplay contract tests для AI, combat/reload/deployables, collision, progression и HUD;
- deterministic replay scenarios для boar state machine, damage rolls, reload, hit ordering и deployables;
- отсутствие возврата вынесенной simulation logic в runtime;
- headless Chrome/WebGL boot до маркера `data-forest-boot="ready"`;
- diff hygiene через `git diff --check`;
- отдельный job `browser-regressions`: combat, menu, progression, shop, lifecycle, localization, performance и performance-input на Playwright/Chromium, журналы и скриншоты в артефакте `forest-browser-qa` (7 дней).

CI и браузерные регрессии не заменяют полный естественный забег: физическая GPU, Web Audio, баланс и длительная охота требуют отдельного interactive/manual уровня. Pointer Lock проверяется в браузерных сценариях, но не гарантируется для всех браузеров и окружений.

### Проверки UI 2.0

```bash
node tests/menu-contracts.mjs
```

### Воспроизводимые браузерные регрессии

Нужны Node.js 24.13.0, npm, Python 3; CDN нужен только для резервной загрузки Three.js. Production-сборка по-прежнему не требует npm. Из корня проекта:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install chromium
npm run test:browser
```

На Linux при отсутствии системных библиотек используйте `npx --no-install playwright install --with-deps chromium` (в CI это отдельный шаг). Версии Playwright 1.65.2 и совместимого Chromium закреплены зависимостью и lockfile. На компьютере с другими установками Playwright можно установить `PLAYWRIGHT_SKIP_BROWSER_GC=1` перед установкой браузера, чтобы не удалять старые кэшированные версии.

Runner `scripts/run-browser-qa.mjs` запускает локальный threaded HTTP-сервер на 127.0.0.1 со свободным портом, последовательно выполняет восемь наборов и останавливает сервер. Ошибка любого набора возвращает ненулевой exit code; остальные наборы продолжаются для диагностики. Артефакты каждого запуска: `qa-output/browser/run-*/` или подкаталог `QA_OUTPUT`, включая `http.log`, `summary.json`, журналы наборов и скриншоты. При отказе запуска браузера скриншот невозможен, но журнал ошибки сохраняется. В CI артефакт доступен и при неуспехе, если файлы успели создаться.

Основные наборы (см. актуальный список в runner): `combat-browser.mjs` — стрельба, попадания, FOV и перезарядка; `menu-browser.mjs` — меню, шесть размеров, настройки, язык, управление, сохранения и UI-фикстуры; `progression-browser.mjs` — награды, игровое время контрактов, пауза, очередь улучшений и Pointer Lock; `lifecycle-browser.mjs` — kills/elite/combo, реальная цепочка уничтожения сущности, босс, смертельный кадр, второй шанс, итоговые записи и повторная охота; `localization-browser.mjs` — RU/EN, прогресс и настройки; `performance-browser.mjs` — контроль рендеринга в паузе, resize, видимости FX-света, FPS и адаптивной графики (управляемые фикстуры). Дополнительно `shop-browser.mjs` и `performance-input-browser.mjs` входят в набор по умолчанию.

Отдельный сценарий можно запустить с собственным HTTP-сервером: `node tests/combat-browser.mjs`, `node tests/menu-browser.mjs` или `node tests/progression-browser.mjs` или `node tests/lifecycle-browser.mjs`. Для отдельных наборов с автоматическим HTTP-сервером: `npm run test:browser -- --lifecycle`, `npm run test:browser -- --localization` и `npm run test:browser -- --performance`. Локальные браузерные наборы используют эмулированный Pointer Lock и не захватывают системный курсор. В GitHub Actions нативный захват остаётся в combat/menu/progression/lifecycle; локализация и производительность используют эмуляцию всегда. Локальный прогон не доказывает нативный захват. `FOREST_SAFE_POINTER_LOCK=1` принудительно включает безопасный режим. По умолчанию адрес `http://127.0.0.1:8765/`; переменная `FOREST_URL` позволяет его переопределить при отдельном запуске. Для нестандартной локальной среды доступны `CHROME_PATH`, `PLAYWRIGHT_MODULE` и `PYTHON` (runner). Обычный воспроизводимый запуск не требует этих переопределений. Тестовые хуки вводятся только в браузерную фикстуру, не в production-код. Headless/SwiftShader не доказывает производительность физической GPU.

### Профиль производительности

`npm run test:browser -- --performance` сохраняет `performance.json` и скриншоты: seed 123456789, 1280×720, фиксированная сцена, два коротких замера на Low/Medium/High при заблокированном в фикстуре adaptive level 0. Записываются FPS, p50/p95 интервала кадров и времени CPU-отправки рендера, draw calls, треугольники, число GPU-ресурсов и приблизительный JS heap (если доступен). Измерение отправки команды не является GPU timer. Автоматические assertions проверяют поведение, а не аппаратно-зависимый порог FPS. После замеров отдельно проверяются пауза, resize, возобновление, FX-свет и синтетический сценарий 5 FPS; хук существует только в тестовом ответе. `FOREST_PERF_BASELINE=1` предназначен только для сравнения с прежней реализацией и отключает новые assertions, поэтому не используется в CI.

В игре FPS считается по реальному времени, отдельно от ограниченного dt симуляции. Статические игровые экраны не перерисовываются каждый кадр; изменение размеров/качества вызывает redraw. Неактивные источники света FX исключаются из рендера. Нагрузка физической GPU и частота кадров на конкретном ПК требуют отдельного замера.

### Естественная охота (диагностика, не обязательный CI)

```bash
npm run test:browser -- --natural
```

Сценарий `tests/natural-hunt.mjs` использует неизменённый игровой runtime, видимый HUD, клавиатуру и эмулированный Pointer Lock с синтетическими относительными движениями мыши, без перехвата исходников или записи в игровое состояние. Применяется эвристическое наведение по скриншоту; длительность и результат зависят от случайного мира и скорости WebGL. `FOREST_NATURAL_DIFFICULTY` принимает easy/normal/hard (по умолчанию normal), `FOREST_NATURAL_SECONDS` — целое 30–900 секунд (по умолчанию 180). Победа над боссом подтверждается видимым сообщением о победе, а не только исчезновением полосы HP. Сохраняет скриншоты, журнал и `natural-result.json` с подтверждёнными этапами и недостающими проверками; при неполном покрытии возвращает ненулевой exit code. Не считать частичный забег полным E2E.

### Диагностика Web Audio (опционально)

`npm run test:browser -- --audio` наблюдает фактический запуск осциллятора выстрела и состояние AudioContext в Chromium. Системный звук отключён для теста, Pointer Lock эмулируется; слышимость и субъективное качество требуют отдельной проверки.

### Рекомендуемый runtime smoke test

1. Открыть стартовое меню.
2. Изменить сложность и графику.
3. Начать охоту.
4. Проверить движение, бег и прыжок.
5. Проверить стрельбу и прицел.
6. Подобрать новое оружие.
7. Проверить переключение оружия и перезарядку.
8. Установить капкан и мину.
9. Получить новый уровень и выбрать улучшение.
10. Выполнить контракт.
11. Проверить появление босса.
12. Проверить смерть, итоговый экран и сохранение рекорда.

## Безопасность

[SECURITY.md](../SECURITY.md) · [Bug reports](https://github.com/zeter1/ForestHunter/issues/new?template=bug_report.yml).
