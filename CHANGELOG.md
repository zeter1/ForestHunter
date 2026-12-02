# Changelog

### 2026-12-02T20:13:27+03:00 — Скриншоты Forest Hunter на GitHub

- В русскую и английскую версии README добавлены главное меню и четыре боевых кадра с разным оружием.

### 2026-12-02T19:50:52+03:00 — Онлайн-запуск Forest Hunter

- В русскую и английскую версии README добавлена ссылка на [браузерную версию игры](https://dkoles.com/Games/ForestHunter/index.html).

### 2026-12-02T19:13:44+03:00 — Gameplay Reliability (цикл 04, локально)

- Исправлено: после смертельного AI-удара не выполняются оставшиеся игровые действия кадра (подбор, огонь, deployable kills); кинематографическая камера и итоги сохранены.
- Исправлено: Alpha Boar появляется после 2,5 с активного игрового времени, без расходования задержки в паузе/прокачке; pending отменяется при смерти.
- Добавлен `tests/lifecycle-browser.mjs`: 11 сценариев контрактов, босса, смерти, второго шанса, повторной охоты и истории; обязательный браузерный runner расширен до 4 наборов.
- Добавлен opt-in `tests/natural-hunt.mjs` без хуков: реальный ввод, видимый HUD, скриншоты, отчёт о неполном покрытии. Лучший забег: 46 с, 180 очков, 2 убийства, 1 headshot, уровень 2, выбор улучшения, сохранение и новый старт. Естественный контракт до конца и босс не подтверждены.
- Проверено локально: RED→GREEN двух дефектов, синтаксис, структура, contracts, replay, menu contracts, YAML, 4/4 browser suites. Параметры баланса, графика и формат сохранений не изменены.
- Цикл 03 закрыт фактически: PR #4 merged, main 89847591c362d03e0b4aef7651695f17be918193, CI 46914486398 — 2/2 PASS. Цикл 04 не опубликован.



### 2026-12-02T18:15:30+03:00 — Воспроизводимые браузерные регрессии и CI

- Добавлен отдельный job browser-regressions с закреплёнными Playwright/Chromium и Node.js, запуском combat/menu/progression и диагностическими артефактами.
- Добавлен локальный runner `npm run test:browser`: свободный loopback-порт, threaded HTTP-сервер, журналы, summary и корректный ненулевой exit code при отказах.
- Стабилизирована проверка начальной блокировки карточек улучшений без изменения игрового runtime. Зафиксирован промежуточный RED и финальный GREEN.
- Проверено локально: 3/3 браузерных набора, статические проверки, lockfile, негативные контроли и YAML. Удалённый CI ожидает отдельного разрешения на публикацию.

### 2026-12-02T17:58:17+03:00 — Надёжность контрактов и последовательной прокачки

- Исправлено: следующий контракт выдаётся после 2,2 секунды активного игрового времени; пауза и меню улучшений не расходуют этот интервал.
- Исправлено: между последовательными выборами улучшений отсутствует незащищённый промежуток 520 мс; следующий экран блокирует ранний ввод. Ожидающие улучшения обрабатываются при восстановлении Pointer Lock без отложенного перехода.
- Добавлен tests/progression-browser.mjs: однократное начисление награды, пауза, уровень, выбор двух улучшений, возобновление охоты, отсутствие лишнего выстрела.
- Проверено: два RED→GREEN сценария, все JS/MJS, структура, контракты, replay, меню и бой. Баланс наград и формат сохранений не изменены.

### 2026-12-02T17:29:10+03:00 — Стабильность прицеливания и браузерной регрессии

- Исправлено: при удержании ПКМ смена оружия клавишами или колесом сразу обновляет FOV по выбранному оружию; отпускание ПКМ и пауза восстанавливают обычный обзор.
- В runtime единый обработчик состояния прицеливания синхронизирует камеру, флаг игрока и прицел; характеристики оружия и баланс не изменены.
- Браузерный тест изолирует случайные контракты от проверки боя и перезарядки, проверяет смену оружия под прицелом и отсутствие дополнительных выстрелов; тесты боя и меню логируют сетевые ошибки.
- Проверено: RED (FOV 40 вместо 14), GREEN (14), синтаксис, структура, контракты, replay, меню и бой в Chrome/Playwright. Подробности и ограничения — docs/DEVELOPMENT_LOG.md.

### 2026-12-02T17:11:43+03:00 — Исправление регистрации попаданий и ввода стрельбы

- Исправлено: runtime ошибочно читал first.data, хотя selectHitCandidate возвращает только type и distance. Ветки попадания по врагу, препятствию и объекту используют исходные записи пересечения.
- Исправлено: быстрый клик между кадрами больше не теряется; выстрел обрабатывается при нажатии с сохранением ограничений магазина, перезарядки и темпа. Луч и положение вспышки вычисляются до отдачи.
- Исправлено: темп стрельбы меньше одного выстрела в секунду больше не округляется вверх; пустой магазин не вызывает звук на каждом кадре.
- Регрессия: воспроизведено исключение до правки; браузерный тест после правки проверил урон, индикатор попадания, выстрел в препятствие и объект, промах, убийство, очки/XP, полуавтоматический и автоматический ввод, перезарядку и паузу.

### 2026-12-02T17:05:12+03:00 — Forest Hunter UI 2.0

- Новое главное меню, пауза, настройки, управление, контакты, история и результаты; RU/EN для меню, оригинальные SVG-иконки всех 18 улучшений, статический и опциональный 3D-фон.
- Сохранение предпочтений, переназначение клавиш, независимые каналы громкости, FPS, reduced motion, фиксация сложности и безопасный Pointer Lock; подтверждение выхода и перезапуска.
- Исправлено: исходный вызов отсутствующей функции getBoarCap при первом запуске охоты.
- Проверено: структура, syntax, gameplay contracts, replay и menu contracts; Playwright на шести размерах до 4K, реальные start/pause, отрицательный Pointer Lock, управляемая фикстура улучшений и результатов. Ограничения в docs/UI2-QA.md.

### 2026-11-16T20:53:17+03:00 - Контакты для связи в README

- Документация: контактный раздел внизу README оформлен единым списком из 12 адресов; добавлены недостающие ссылки, включая https://dkoles.com/, и уточнена подпись Telegram-группы.

### 2026-10-11T15:05:24+03:00 — Переключатель языка только в начале README

- Исправлено: в русском и английском README оставлен один переключатель языка перед заголовком; повтор из контактов удалён.
- Сохранено: все контакты и остальной текст README, код и поведение приложения.
- Проверено: точное сравнение с исходным текстом после удаления повтора и переноса верхнего переключателя; `git diff --check`.

### 2026-10-11T14:07:46+03:00 — Все контакты разработчика в README

- Добавлено: Facebook, VK, Instagram, TenChat, X, Threads, OK и Telegram-группа «обо мне, проекты и чат».
- Документация: русский README и отдельный английский README_EN.md; адреса видны целиком; сохранены Email, личный Telegram и LinkedIn.

### 2026-10-11T12:14:05+03:00 — Понятный вход в проект для пользователей и разработчиков

- Изменено: в README добавлены назначение, скачивание исходников, первые шаги, требования и ссылки на техническую документацию.
- Добавлено: краткий AGENTS-маршрут к существующим владельцам документации.
- Уточнено: WebGL/CDN-требования, настольное управление и граница между CI и реальным игровым сценарием.

### 2026-10-11T10:41:42+03:00 — Контакты разработчика в README

- Добавлено: в самом низу README размещены ссылки на почту, Telegram и LinkedIn разработчика без подписей сервисов и значков.

## 2026-09-25 — Web Architecture & CI 2.2

### Deterministic simulation

- Boar state transitions/timers вынесены в `stepBoarState(..., rng)`; runtime исполняет returned movement/damage/animation actions.
- Critical damage roll переведён на injected RNG contract через `rollShotDamage`.
- Reload timeline вынесен в `stepReloadFrame`.
- Deployable arming/lifetime и nearest-target selection разделены на pure simulation contracts.
- Obstacle/prop/boar hit ordering вынесен в `selectHitCandidate`.
- Добавлен `src/core/seeded-rng.js` для воспроизводимых regression scenarios.

### Regression replay

- Добавлен versioned fixture `tests/fixtures/forest-replay.json`.
- `tests/scenarios.mjs` replay-ит 150 boar frames, 20 seeded damage rolls, reload timeline, deployable targeting и hit ordering.
- GitHub Actions запускает deterministic replay scenarios перед headless WebGL boot.
- Replay test поймал edge case: отсутствующая hit-distance (`null`) превращалась через `Number(null)` в `0`; hit selector теперь явно различает missing и real distance.

### Совместимость

Three.js movement, raycasts, effects, audio, pointer lock и damage side effects остаются runtime concerns. Обычный gameplay продолжает использовать `Math.random`; seeded RNG предназначен для regression proof.

## 2026-09-25 — Web Architecture & CI 2.1

### Архитектура

- Environment/InstancedMesh ownership вынесен в `src/game/environment.js`.
- Upgrade catalog и XP/level/boss-trigger transitions вынесены в `src/game/progression.js`.
- Boar attacker/queue/charge/variant/cap policies вынесены в `src/ai/boar-brain.js`; Three.js entity shell сохранён в runtime.
- Weapon state, fire gate, damage, reload, deployable и blast math вынесены в `src/weapons/combat-rules.js`.
- Ray/collider geometry вынесена в `src/weapons/geometry.js`.
- HUD calculations вынесены в `src/ui/hud-model.js`.
- `src/game/runtime.js` сокращён и оставлен side-effect/orchestration boundary.

### Verification

- Добавлен `tests/contracts.mjs` для AI, weapon/reload/deployable, collision, progression и HUD contracts.
- Structural validator фиксирует новые module boundaries.
- GitHub Actions запускает contract tests перед headless Chrome/WebGL boot smoke.
- Floating-point assertions проверяют числовой contract с допуском, а не двоичное представление decimal literal.

### Совместимость

Pointer lock, Web Audio, реальные GPU performance и полный интерактивный gameplay остаются отдельным runtime/manual уровнем проверки.

## 2026-09-25 — Web Portfolio Architecture & CI 2.0

### Изменено

- Большой inline gameplay runtime вынесен из `index.html` в `src/game/runtime.js`.
- Выделены `src/core`, `src/game`, `src/ai`, `src/weapons`, `src/audio` и `src/ui`.
- Config/difficulty/boar variants, weapon definitions, Web Audio и DOM cache перенесены в отдельные subsystem modules.
- LocalStorage access переведён через узкий `src/core/storage.js` boundary.
- Добавлены `docs/ARCHITECTURE.md` и `scripts/validate-structure.mjs`.
- GitHub Actions усилен headless Chrome boot smoke с runtime-ready marker.
- README синхронизирован с текущей архитектурой.

### Совместимость

Основная gameplay logic сохранена и переносится постепенно. Headless smoke подтверждает boot/runtime initialization, но не заменяет интерактивную проверку pointer lock, Web Audio, GPU performance и баланса.
