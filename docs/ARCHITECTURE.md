# Архитектура Forest Hunter

## Цель

Forest Hunter развивается как browser-first Three.js/WebGL FPS с постепенным extraction subsystem boundaries. В 2.2 runtime ещё сильнее отделён от deterministic simulation: AI transitions, stochastic damage roll, reload/deployable timelines и hit ordering можно replay-ить без WebGL.

## Bootstrap

`index.html` загружает:

1. `src/core/storage.js` — localStorage JSON boundary.
2. `src/core/seeded-rng.js` — deterministic PRNG для regression replay.
3. `src/game/config.js` — world/gameplay constants.
4. `src/game/progression.js` — upgrades и XP transitions.
5. `src/game/performance.js` — чистые frame meter, адаптивная политика и режим рендера.
6. `src/game/environment.js` — terrain/instancing/decorations.
7. `src/ai/config.js` — difficulty/variants.
8. `src/ai/boar-brain.js` — boar state simulation + attacker/queue/charge policy.
9. `src/weapons/config.js` — weapon definitions.
10. `src/weapons/geometry.js` — collision geometry.
11. `src/weapons/combat-rules.js` — fire/damage/reload/deployable/hit-order simulation.
12. `src/audio/audio-system.js` — Web Audio.
13. `src/ui/dom-cache.js` — DOM cache.
14. `src/ui/game-locale.js` — словарь RU/EN с ключами и параметрами для игровых сообщений.
15. `src/ui/hud-model.js` — HUD model с явным параметром языка.
16. `src/ui/menu-icons.js` — набор оригинальных SVG-иконок.
17. `src/ui/menu-locale.js` — локализация меню RU/EN.
18. `src/ui/menu-controller.js` — диалог, общий компонент настроек, предпочтения, клавиши, рекорды, история.
19. `src/game/runtime.js` — Three.js entities, input, raycasts/effects и side-effect orchestration.

CSS меню вынесен в `src/styles/menu.css`; `src/assets/` хранит векторный фон и favicon. Runtime владеет состоянием забега, очередью улучшений, pointer lock и фактическими игровыми параметрами. Menu controller владеет навигацией, фокусом, настройками интерфейса и локальным журналом. Старые ключи `forestHunterBest` и `forestHunterSettingsV2` совместимы; новые настройки и история используют собственные versioned storage keys.


## Локализация

`game-locale.js` форматирует стабильные ключи и вложенные параметры на RU/EN с русским языком по умолчанию. Идентификаторы оружия, контрактов и противников не меняются; перевод выполняется только на границе отображения. Настройка языка остаётся в `forestHunterUi2`. HUD сравнивает готовые строки с кешем, статические метки и активные уведомления обновляются при смене языка; наблюдатель меню не распространяется на игровой HUD. В тесте локализации Pointer Lock эмулируется только в браузерном контексте — реальный захват курсора не требуется.

## Performance boundary

`performance.js` владеет wall-time FPS (окно 4 с), чистой политикой adaptive level 0–2 и выбором live/static/preview/hidden. Runtime продолжает использовать прежний ограниченный dt симуляции (до 0,1 с), отдельно передавая rawDt измерителю. При паузе или ручном выборе качества накопление FPS сбрасывается; до первого валидного окна отображается FPS —. Уровень качества снижается после двух окон ниже 34 FPS или одного ниже 20, восстанавливается после трёх окон выше 56; переход 2→1 имеет собственное RU/EN уведомление.

Runtime сохраняет кадр статических экранов и перерисовывает его при смене режима, размера или качества; live gameplay и death cinematic продолжают рендериться, 3D-превью меню сохраняет ограничение 83 мс. Пулы FX сохраняют 4 muzzle lights и 3 explosion lights, но неактивные источники скрываются из списка освещения Three.js; интенсивность/время жизни активных эффектов не изменены. Это уменьшает число видимых lights в покое, но может изменить shader permutations при активации. Четыре света костров сохранены. Повторные записи HUD/размеров canvas пропускаются, если значение не менялось. Деревья, геометрия, collision/AI/баланс и сохранения остаются прежними.

`tests/performance-browser.mjs` измеряет одинаковый seeded world с закреплёнными настройками в управляемой фикстуре; не требует физической GPU или нативного Pointer Lock, не задаёт строгого FPS-порога для CI. Сохраняет JSON, скриншоты и диагностические журналы. Реальные GPU timer и длинный боевой профиль остаются отдельным уровнем проверки.

## Deterministic simulation boundary

### Boar entity decisions

`stepBoarState(state, context, dt, rng)` владеет переходами IDLE/PATROL/ALERT/CHASE/CHARGE/ATTACK, timers и stochastic cooldown/patrol generation. Runtime передаёт distance/world context и исполняет returned actions через Three.js movement, damage и animation.

### Combat timeline

`rollShotDamage(..., rng)` отделяет stochastic crit roll от rendering. `stepReloadFrame` моделирует reload timeline. `advanceDeployableState` + `selectDeployableTarget` отделяют arming/lifetime/nearest-target policy от mesh side effects. `selectHitCandidate` фиксирует ordering obstacle/prop/boar после raycasts.

### Replay fixtures

`tests/fixtures/forest-replay.json` + `tests/scenarios.mjs` воспроизводят:

- 150 кадров boar CHASE → CHARGE → ATTACK;
- 20 seeded damage rolls с deadly-shot cadence;
- полный reload timeline;
- hit-order и deployable target contracts.

Это дополняет unit-style `tests/contracts.mjs` последовательностными regression scenarios.

### Контракты, переходы прокачки и жизненный цикл охоты

Runtime назначает завершённому контракту nextAt относительно runSeconds; замена выполняется только в активной ветке animate. Награда выдаётся до этого интервала и защищена флагом completed. Очередь улучшений остаётся в runtime: следующий заблокированный экран создаётся синхронно после выбора предыдущего, а отложенное получение при паузе обрабатывается после восстановления Pointer Lock.

Появление Alpha Boar планируется через `bossSpawnAt = runSeconds + delay/1000`: 2,5 с активной охоты, без расходования задержки в паузе или на экране улучшений. Повторное планирование защищено флагами pending/active, при смерти pending очищается. После смертельной атаки runtime прекращает обновление остальных противников и последующих действий игрового кадра; death cinematic и вывод итогов продолжаются отдельно. Формат localStorage и характеристики наград не меняются.

Локальная интеграционная проверка tests/progression-browser.mjs запускается с HTTP-сервером и Playwright, как combat-browser.mjs и menu-browser.mjs. Она использует контролируемую фикстуру для событий контракта и XP, но исполняет реальные обработчики UI и игры. Можно передать аргумент contract или queue для отдельного сценария; без аргумента запускаются оба.


## Verification

CI выполняет:

`syntax → structural validation → contract tests → deterministic replay scenarios → menu contracts → headless Chrome/WebGL boot → diff hygiene`.

Отдельный job `browser-regressions` использует `npm ci`, Playwright 1.65.2 и поставляемый им Chromium, Node.js 24.13.0 и Python 3. `scripts/run-browser-qa.mjs` выделяет свободный loopback-порт, запускает threaded HTTP-сервер с очередью 64, выполняет combat/menu/progression/lifecycle/localization/performance последовательно и возвращает ошибку, если любой набор завершился неуспешно. `tests/browser-diagnostics.mjs` регистрирует ошибки страницы, сетевые сбои, предупреждения и ошибки консоли; при наличии открытой страницы сохраняет скриншот отказа. CI загружает журналы, summary и скриншоты с retention 7 дней. Игровые модули не зависят от npm.

Набор `tests/lifecycle-browser.mjs` проверяет контрактные события, Boar.takeDmg → die → registerKill, жизненный цикл босса, отсутствие действий в смертельном кадре, второй шанс, историю/рекорды и новый забег. Хуки существуют только в перехваченных тестовых ответах. Отдельная команда `npm run test:browser -- --natural` не входит в обязательный CI и использует оригинальную игру, видимый HUD и обычный ввод; отчёт о неполном забеге не является PASS.

Headless boot подтверждает initialization до `data-forest-boot="ready"`. Браузерные фикстуры расширяют покрытие Pointer Lock, UI, стрельбы и прогрессии; Web Audio, реальная GPU, feel стрельбы, естественный длинный забег и полный баланс остаются interactive/manual proof layers.
