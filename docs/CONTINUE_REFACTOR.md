# Актуализация RF06 — 2026-12-14T10:45:14+03:00

R88 RF06 recheck: full actor-camera FAIL both seeds on GTX 1660 SUPER D3D11: 123456789 run-X3421N exit 1, 42 run-EOfdmv exit 1; source/test SHA identical, 123/123 manifest drift=0 after each. Kernel 3820/3820 each, movement/deep/core=0. Residual 10/8, chaseEye 62/23, reciprocal 1/1, RAF 1/0, extendedEye 48/48, nearCuts 8/10, poseConflicts 116/119, poseEye 114/116 of 240 each; all 230 eye cases overlap measured front>attackReach, 5 conflict-only, max conflict .358433. Scale 2.016: 4/240 eye; 2.184: 226/240. Worst eye depth .299981/.299432. Evidence qa-output/rf06-r88-recheck/pose-analysis.jsonl and reports. Mechanism: fixed clipped-core footprint excludes terminal muzzle; poseReach fixture sets player at root range, directly animates mesh; static collision expansion alone cannot pass that fixture and risks unreachable attack. Need owner-approved mechanics scope before game changes: evaluate separate eye clearance + contact-surface attack semantics vs visual-only pose correction; preserve damage, RNG, world occlusion, reach fairness and existing test assertions; do not treat correlation as complete causal proof for dynamic cases. RF06 BLOCKED, RF01–05 DONE, 50%. No game/test edits.

Сначала прочитай актуальный ROADMAP/NEXT_SESSION. Не перезапускай уже выполненные два baseline без изменения исходников или конкретной гипотезы. Следующий шаг — подготовить точный scope согласования механики; не редактировать игровую механику без разрешения.

# Forest Hunter — продолжение рефакторинга с R88

## Цель и доступ
Проект: G:\МОЯ Веб-разработка\Forest Hunter\ForestHunter-UI2. Работай с реальным кодом через Bridgerator. Цель: декомпозиция, рефакторинг и документация, чтобы Codex находил точного владельца/тест и расходовал меньше контекста. Сохраняй геймплей, визуал, RNG, управление, сохранения и classic scripts/file://. Не запускай внешние AI-агенты. Навыки: G:\Мои навыки — выбирай по задаче, читай SKILL.md и нужные references; улучшай только при доказанной пользе, с бэкапом. Не коммить/пушить/деплоить, не сбрасывать чужие dirty изменения.

## Первые действия
1. Сверь метку game-version/revision в index.html, git status, наличие активного QA. Не откатывай свежие правки. Прочитай AGENTS.md, docs/CODE_MAP.md, **только первый блок** docs/NEXT_SESSION.md и секцию REFACTOR между маркерами в docs/ROADMAP.md. История — по необходимости.
2. Поиск: node scripts/code-map.mjs <символ>; --tests добавляет tests; --file src/game/runtime.js ограничивает чтение; --file index.html находит inline HUD и bootstrap; --file повторяем. Не читай packed assets, node_modules, qa-output, Audio, art-source или весь runtime.
3. Текущая игра R88 (2026.12.14-improved); последний принятый пакет R77. Если актуальная ревизия новее — сверяй и не повторяй QA без причины. ROADMAP — авторитетный план.

## Что сделано в R88
- createShopGuideState(seconds) в src/ui/hud-model.js владеет идентичностью визита, оставшимся активным временем, enter/advance/isVisible. runtime сохраняет DOM, локализацию, эффекты, вход/выход магазина, порядок вызовов. SHOP_GUIDE_SECONDS=10. tests/shop-browser.mjs читает getter remaining вместо прежней переменной, assertions не ослаблены.
- tests/contracts.mjs сравнивает прежнюю семантику с новым state API (RED missing function → GREEN, lazy insideShop read, пауза, reset, истечение, другой магазин).
- code-map.mjs: --file (src/tests, явно index.html), ранжирование объявлений по имени, skip packed sobol/sled/arsenal, ограниченный вывод; tests/code-map-contracts.mjs RED→GREEN.
- Карта CODE_MAP компактнее; 16039 → 10389 UTF-8 bytes (-35.2%); два ранее читавшихся packed файла суммарно 797263 bytes теперь не читаются. Это **не** измерение токенов или всего RF09. runtime R87 251817 → R88 251673 bytes, 4832 строки; не считать это большой декомпозицией.
- QA: 6 JS/MJS syntax, validate-structure, contracts, scenarios, menu-contracts, code-map-contracts, git diff --check PASS (CRLF предупреждения). R87 SHOP_ITEMS_ONLY run-KJlY2g → R88 run-AMinpz PASS exit 0, seed 123456789, Chromium 159, реальный renderer GTX 1660 SUPER ANGLE D3D11; 4 guide/position записи побайтно одинаковы, 18 товаров, 27 лучей, 10 секунд, E/У/F4, RU/EN, повторный вход/перезапуск. Тесты имитируют ввод; не доказано физическое переключение раскладки. 123 файла в after QA manifest, drift=0. Game diff относительно R87: только index.html, runtime.js, hud-model.js. Артефакты qa-output/rf-docs-r87/ (backup, red logs, guide-comparison, manifests, context-metrics, browser logs). Full shop, full general runner, file://, нативный ввод/звук/естественный gameplay на R88 НЕ ПРОВЕРЕНЫ. Не обещай 100%.

## Блокер RF06 (главный следующий шаг)
R75 и R77 full actor-camera FAIL FH-WORLD-006B/R02; R87 свежий baseline run-SUUHmQ, exit 1, drift=0, seed 123456789, D3D11: kernel 3820/3820, deep/core/movement failures 0; residualMuzzleEye=10, chaseEye=52, reciprocalEye=1, rafEye=1, extended eyeViolations=13, nearCuts=31, poseConflicts=116, poseEyeViolations=114, fullCameraPass=false. R88 full-camera выполнен на обоих seed, FAIL; см. новый блок в начале. Не считать scoped core PASS полным. Предыдущий анализ: posed muzzle выходит за root-centered attack entry reach; гипотезу проверять измерениями, не подменять доказательство. Не менять near-plane/scale/damage/visibility, не ослаблять assertions или таймаут. Не проводить массовую RF07 до снятия блокера. Если для лечения необходима правка игровой механики, согласовать отдельный точный scope с владельцем; независимые чистые задачи допускаются без изменения критерия.
- Сверь R88 manifest и повтори свежий full actor-camera на seed 123456789 и 42 (последовательно; отдельные QA_OUTPUT, FOREST_ACTOR_HARDWARE=1, FOREST_WORLD_SEED; снять FOREST_CAMERA_CORE_ONLY/FOREST_CAMERA_VERTICAL_ONLY).
- Локализуй точное расхождение pose/attack entry reach с помощью узких диапазонов теста и владельцев AI, geometry, runtime. Получи измеримый RED, затем кандидат с сохранением справедливой дальности, no regressions. При отдельном согласованном исправлении — обе seed, world/knockback, pointer-lock, lifecycle all, full shop на одной frozen ревизии; только тогда RF06 DONE.

## Карта до завершения (снимок, ROADMAP авторитетен)
| RF | Статус | Осталось |
|---|---|---|
| RF01–05 | DONE | принятые пакеты: базовая карта, lifecycle, магазин/GPS, combat, AI/boar |
| RF06 | BLOCKED | полный camera gate и соседние регрессии |
| RF07 | TODO | environment, weapon-visual, FX: независимые границы, matched visual/performance QA, без регенерации packed |
| RF08 | TODO | runtime coordinator, HUD, lifecycle, доказанные дубли/мёртвые ветки, file:// и public hooks |
| RF09 | TODO (частичная подготовка R88) | проверка индекса/ссылок, пять фиксированных задач (контракт, покупка, выстрел, столкновение, графика), одинаковые диапазоны UTF-8 bytes до/после; если доступен одинаковый tokenizer — токены; ориентир медиана −30%, не смешивать байты/токены |
| RF10 | TODO | frozen revision: Node, полный штатный browser runner, specialist suites, HTTP/file://, RU/EN, сохранения, ограничения |

Прогресс **5/10 = 50%** по принятым пакетам (не оценка времени). RF06 не закрыт; R88 — независимая maintenance-правка и подготовка RF09. Ориентир runtime 1500–2000 строк, не дробить ради количества. Не создавать параллельный roadmap.

## Правила каждой итерации
Перед изменением — backup, exact baseline, проверка конфликтующих работ. RED→GREEN, малый scope, explicit ownership/parameters; не менять RNG и порядок эффектов. После изменения — node --check, validate-structure, tests/contracts.mjs, tests/scenarios.mjs, tests/menu-contracts.mjs, tests/code-map-contracts.mjs, git diff --check и нужные browser suites. Один тяжёлый тест за раз, separate QA_OUTPUT, source manifests before/after, реальные exit codes, PASS/FAIL/NOT RUN. Обновляй CODE_MAP, ROADMAP на месте, первый блок NEXT_SESSION, CHANGELOG с фактическим временем и offset и game-version/revision при изменении игры. Не меняй другие проценты. Отчёт по принятым этапам, блокерам и следующему конкретному шагу. В конце каждого диалога сформируй актуальный .md файл для продолжения (пользователь явно попросил).
