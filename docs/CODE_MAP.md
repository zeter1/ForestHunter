# Карта кода для Codex / разработчиков

**Вход в проект:** [AGENTS.md](../AGENTS.md) → эта карта → нужный владелец, вызывающий код, ближайший тест. Текущая ревизия — meta `game-version` в index.html; состояние рефакторинга — только секция REFACTOR в [ROADMAP.md](ROADMAP.md). Для продолжения читать первый блок [NEXT_SESSION.md](NEXT_SESSION.md), не всю историю.

## 1. Поиск без загрузки монолита

```sh
node scripts/code-map.mjs
node scripts/code-map.mjs createHuntContract
node scripts/code-map.mjs --tests advanceHuntContract
node scripts/code-map.mjs --file src/game/runtime.js updateShopGuide
node scripts/code-map.mjs --file index.html shop-guide
node scripts/code-map.mjs --tests --file tests shopPurchaseQuote
node scripts/code-map.mjs --file src/game/progression.js --file src/game/runtime.js shopPurchaseQuote
```

Без символа — перечень файлов и длина. Поиск без --file: src; с --tests: также tests. Повторяемый --file ограничивает чтение заданными файлами/каталогами (index.html включается только явно). Объявления искомого имени первыми; до 5 строк на файл, до 30 файлов при поиске. Для всех совпадений и контекста — rg -n по конкретному файлу или Select-String. Packed assets определяются до чтения; даже явный --file не распаковывает их. Код возврата: 0 совпадение/список, 1 нет результатов, 2 ошибка аргументов. Если владелец указан в таблице, один запрос по его символу с повторяемым --file (владелец и runtime); --tests только если ближайший бизнес-тест неизвестен. Не повторяйте поиск по обёртке без необходимости.

## 2. Владельцы и тесты

Пути модулей относительно src/, тесты относительно tests/. Поиск владельца не отменяет проверку runtime call site и порядка эффектов.

| Задача | Владелец и символы | Ближайшая проверка |
|---|---|---|
| Контракты охоты | game/hunt-contracts.js: createHuntContract, advanceHuntContract; runtime: награды, таймер, HUD | contracts.mjs, lifecycle-browser.mjs, progression-browser.mjs |
| Цены, запасы, корзина | game/progression.js: shopPurchasePlan, shopPurchaseQuote, shopCartAddition, createShopCart, stockOffer, shopSaleOffer | contracts.mjs, shop-browser.mjs |
| Прилавок продавца (E / F4), прокрутка, сравнение и иконки | index.html: shop-screen, game/runtime.js: openShop, renderShop, ui/shop-catalog.js: createShopCatalog, ui/shop-art.js: shopArt, styles/shop.css | shop-browser.mjs, mastery-browser.mjs |
| Магазин, товар, двери | game/runtime.js: createShops, buildShop, shopInteraction, updateShopDoors, completeShopPurchase, checkoutShopCart, sellShopItem; assets/shop-visual.js, assets/arsenal.js (packed), assets/shopkeeper-visual.js | shop-browser.mjs |
| Охрана и звери у входа | ai/shop-guards.js (цена, очередь, разброс), game/shop-defense.js (посты и цели), game/runtime.js (hireShopGuard, guardShot, updateShopTrails, shopTrailSpawn, updateBossRange), assets/guard-visual.js (sculptHead, комплекты), scripts/build-guard.py, ui/shop-catalog.js (renderGuards) | guard-contracts.mjs, shop-hunt.cjs, shop-guards.cjs и guard-alpha.cjs через field-browser.mjs |
| Инструкция покупки (R86–87) | ui/hud-model.js: createShopGuideState (entry, active timer, visibility); runtime: updateShopGuide, updateShopkeepers, shopInteractKey, SHOP_GUIDE_SECONDS; ui/game-locale.js: shopGuideTitle/Steps/KeyE/KeyF4; index.html: #shop-guide, #shop-interact, media queries | shop-browser.mjs (SHOP_ITEMS_ONLY=1) |
| GPS | ui/hud-model.js: selectNavigatorShop, buildNavigatorModel; runtime: equipGps, stowGps, updateNavigator, cycleNavigator; assets/navigator-visual.js | contracts.mjs, shop-browser.mjs, field-gear.cjs, stashes-browser.cjs |
| Тайники, воздушный груз и награды | game/stashes.js (rules, create, loot), game/stash-field.js (createStashField), assets/stash-visual.js (createStashArt, canopyPoint, harness), runtime (initCaches, focusedCache, grantCacheItem, stationBoars), game/progression.js (unlockModule, killCash), ui/field-guide.js | stashes.mjs, stashes-browser.cjs, shop-guards.cjs |
| Рюкзак и сумка зверолова | scripts/build-stash-kit.py и art-source/stash-materials.png → src/assets/stash-kit.js, assets/stash-visual.js (kitPart, template, sync) | stashes-browser.cjs |
| AI/спавн | ai/config.js, ai/boar-brain.js: visitSpawnCandidates, rollBoarStats; runtime: Boar, findSafeSpawn, forestSpawn, spawnBoar, spawnBoss, moveBoarSafely | contracts.mjs, scenarios.mjs, spawn-integrity-browser.mjs, hunt-shore.cjs, actor-attack-exit-browser.mjs |
| Кабан: визуал/попадания | assets/boar-mesh.js: createBoarMesh; assets/boar-visual.js, boar-hit-effects.js, surface-impacts.js; runtime: сцена, жизнь актёра | boar-visual-browser.mjs, boar-support-browser.mjs, boar-relaxed-death-browser.mjs, death-blood-browser.mjs |
| Материалы и растительность | game/runtime.js (throughMaterial, sweepPellet), game/environment.js (foliageContact), game/weather.js (cutFoliage), assets/field-art.js, assets/surface-impacts.js | field-hits.cjs |
| Полёт ракеты | weapons/combat-rules.js (rocketTravel, rocketDrop), game/runtime.js (launchRocket, advanceRockets) | field-gear.cjs, field-hits.cjs, combat-browser.mjs |
| Урон, оружие, перезарядка | weapons/config.js, weapons/combat-rules.js: requiresAim, weaponFireGate, processPelletContacts, isStalePelletContact, reloadCueNames; game/workshop.js (queue, follow), runtime: setAimState, resetTrigger, shoot, hipFireMuzzle, traceShot, sweepPellet, advancePellets, resolveShot, advanceArrows, advanceRockets | contracts.mjs, scenarios.mjs, hip-fire.cjs через coast-browser.cjs, combat-browser.mjs, weapon-visual-browser.mjs |
| Меч «Секач» | weapons/config.js, weapons/combat-rules.js (swordStrike), game/runtime.js (startSword, advanceSword, resolveSword, supplyWeapon), game/progression.js и game/workshop.js (улучшения и кровотечение), assets/sekach.js, assets/sekach-finish.js, assets/boar-hit-effects.js (emitCut), assets/boar-visual.js (markSwordCut), audio/sekach-sounds.js | workshop.mjs, sword.cjs через field-browser.mjs |
| Ловушки, мины | weapons/combat-rules.js; runtime: sledPlacement, updateSledFocus, updateDeployables; assets/weapon-visual.js (sledArt/sledPickupArt), boar-visual.js, krot-effects.js; scripts/build-krot.py («Крот» без лимита и срока), scripts/build-sled.py (детальная геометрия, разделение перекрывающихся поверхностей) | contracts.mjs, boar-death-trap-browser.mjs, localization-browser.mjs |
| Игрок, столкновения, ввод | game/player-rules.js: playerMoveSpeed, pointerLockChangeIntent; weapons/geometry.js (pure sweep/support); runtime: updatePlayer, isBlocked, clipPlayerKnockback, firstObstacleHit, playerTakeDmg | contracts.mjs, world-integrity-browser.mjs, knockback-integrity-browser.mjs, actor-camera-integrity-browser.mjs, pointer-lock-browser.mjs |
| Деревья / индекс | game/tree-spatial-index.js; runtime: Three.js коллайдеры, правила столкновения | contracts.mjs, world-integrity-browser.mjs |
| XP и награды | game/progression.js (`advanceXpState`, `killPoints`, `killStreakPoints`, `killXpReward`), runtime (`registerKill`, `grantXP`, `completeContract`, `updateHUD`) | contracts.mjs, progression-browser.mjs, lifecycle-browser.mjs |
| Приёмы и мастерство | game/mastery.js (`levelOptions`, `evolutionOptions`, `learn`, `wound`, `hit`), game/hunt-field.js (`createHuntField`), runtime (`showUpgradeMenu`, `claimHuntOption`), ui/mastery.js (`card`, `guide`, `log`) | mastery.mjs, menu-browser.mjs с mastery-browser.mjs |
| Мастерская и смена модулей | game/progression.js (GEAR, moduleStats, applyGear, changeGear), ui/shop-catalog.js, ui/shop-art.js, game/runtime.js (completeShopPurchase, sellShopItem) | workshop.mjs, mastery.mjs, mastery-browser.mjs, shop-browser.mjs, field-gear.cjs |
| Эффекты модулей | game/workshop.js (shot, hit, create), ui/workshop.js (createWorkshopView), game/runtime.js (shoot, resolveShot, advanceRockets, triggerDeployable, updateWorkshopHud) | workshop.mjs, field-gear.cjs |
| Язык и полный экран | ui/menu-controller.js (`chooseLanguage`, `applyPrefs`), ui/menu-locale.js, runtime (`applyGameLanguage`, `updateFullscreenButtons`), styles/menu.css | menu-browser.mjs, localization-browser.mjs |
| Об игре и обучение, контакты | ui/field-guide.js (`fieldGuide`), ui/mastery.js (`guide`), ui/menu-controller.js (`open`, `contacts`), styles/menu.css | menu-browser.mjs с mastery-browser.mjs |
| Размер острова, холмы и дальние лагеря | game/config.js (worldSize, coreSize, groundCells), game/environment.js (landHeight, createExtraWoodland, cullWoodland), game/field-sites.js (siteSlope, fieldReserved), game/runtime.js (distantBoar), assets/navigator-visual.js | expanded-world.cjs через coast-browser.cjs, coast-contracts.mjs |
| Рыбацкие лодки, рогоз и иван-чай | scripts/build-shore-boat.py и art-source/boat-planks.png → src/assets/shore-boat.js, assets/field-art.js (dinghy), game/field-sites.js (landings), game/environment.js (woodlandFloor), assets/woodland.js (specimen) | expanded-world.cjs через coast-browser.cjs |
| Стоянки, вышки, колодцы, техника и обломки | game/field-sites.js (createFieldSites, collapse), assets/field-art.js (fieldKit, fracture), assets/field-timber.js (атлас), game/environment.js (openShaft, syncGroundTint), assets/terrain-detail.js (apply), game/runtime.js (useLadder, ramLookout, drinkWater, destroyScenery) | field-sites-browser.cjs, woodland-contracts.mjs, weather-contracts.mjs |
| Хвойные деревья | game/environment.js (tieredCrown, createCrownTiles, selectCrowns, forestHaze, crownSlice, treeSection, fellTree), assets/taiga-optic.js (renderOptic), assets/conifer-shoot.js (встроенный WebP побега), game/runtime.js (firstObstacleHit, destroyScenery) | forest-horizon.cjs через coast-browser.cjs, vegetation-visual-browser.mjs, combat-browser.mjs, performance-input-browser.mjs, gpu-performance-browser.mjs |
| Лес и подлесок | game/environment.js (woodlandFloor, createGrassTiles, createFernTiles, cullWoodland, pressGrass, деревья и коллизии), assets/woodland.js (specimen, clump, dressGrass), game/weather.js (bendGrass, windMaterial) | vegetation-visual-browser.mjs, world-integrity-browser.mjs, boar-death-trap-browser.mjs |
| Рельеф и почва | game/environment.js (groundHeight), assets/woodland.js (habitat и soil, общая карта подлеска, тропы и контактного затенения), assets/terrain-detail.js (листья, гравий, ветки), assets/surface-materials.js (кора, камни, влажность) | woodland-contracts.mjs, terrain-visual-browser.mjs, materials-visual-browser.mjs |
| Побережье, лёд и утопление | game/coast.js (createShore, createCoast, createIce, SEA_LEVEL, ICE_LEVEL), game/environment.js (groundHeight, groundHitDistance), game/weather.js (configure), game/weather-fx.js (skyRadiance), game/player-rules.js (stepBreath, wadingSpeed), game/runtime.js (playerSweep, updateBreathing, shotSpray), audio/audio-system.js (updateNature) | coast-contracts.mjs, coast-browser.cjs, hunt-shore.cjs, boar-support-browser.mjs, knockback-temporal-browser.mjs |
| Исходники леса | scripts/build-understory.py → art-source/understory.blend и src/assets/understory.js. В src/assets/forest-soil.js упакованы локальные карты WebP с [Poly Haven](https://polyhaven.com/en/license) (CC0), адреса семи наборов указаны в заголовках пакета. В картах рельефа почвы RG хранит XY нормали, B — шероховатость. | node tests/woodland-contracts.mjs |
| Погода, свет, FX | game/weather.js (createWeatherFront, configure, update), game/weather-fx.js (weatherSky, createWeatherEffects, dripEdges), game/runtime.js (updateShopVisuals), audio/audio-system.js (updateNature), ui/menu-controller.js (weatherSettings), game/volumetric.js, game/post-processing.js, assets/muzzle-volume.js, surface-impacts.js | weather-contracts.mjs, hunt-shore.cjs, weather-visual-browser.mjs, volumetric-visual-browser.mjs, post-processing-visual-browser.mjs, fx-terrain-integrity-browser.mjs |
| Локальная Three.js r128, очередь шейдеров | vendor/three-r128.js: prepareForestPrograms, cancelForestPrograms, includeForestActors. Вызов из game/runtime.js: FX.prepareEffects | forest-shader-browser.mjs, cold-start-browser.mjs, ultra-graphics-browser.mjs |
| FPS, качество, DPR/тени и ввод | game/performance.js: graphicsProfile, graphicsPixelRatio, applyRendererViewport, applySunShadowBudget, mouseLookDelta, playerHorizontalBasis, frame diagnostics; game/environment.js: applyVisualBudget, stable crown profiles; runtime: input, frame instrumentation | contracts.mjs, performance-browser.mjs, performance-input-contracts.mjs, performance-input-browser.mjs, gpu-performance-browser.mjs |
| Модели оружия, руки, оптика | assets/weapon-visual.js, assets/weapon-texture-patterns.js (чистые fillWeaponSurfacePixels/fillWalnutPixels/fillTaigaPixels), assets/taiga-optic.js, assets/grom-effects.js; генераторы scripts/build-*.py | weapon-visual-browser.mjs, model-animation-visual-browser.mjs |
| Звук / голос | audio/audio-system.js (playField, updateNature, updateMusic), audio/field-sounds.js, audio/forest-music.js, audio/shop-voice.js, game/runtime.js (snd, updatePlayer) | field-audio.cjs через coast-browser.cjs, audio-browser.mjs, shop-browser.mjs |
| Меню, HUD, RU/EN, настройки | ui/hud-model.js, game-locale.js, menu-controller.js, menu-locale.js, dom-cache.js, game/runtime.js (updateHUD, updateSlots), styles/menu.css, styles/hud.css, assets/hud-icons/, index.html | contracts.mjs, menu-contracts.mjs, localization-browser.mjs, menu-browser.mjs, natural-hunt.mjs |
| Lifecycle, кэш, сохранения, RNG | game/runtime.js: init, setPaused, initSettingsControls; game/runtime-cache.js, game/offline-worker.js (сборка scripts/build-ucoz.cjs), core/storage.js, core/seeded-rng.js | offline-browser.mjs, cold-start-browser.mjs, lifecycle-browser.mjs, scenarios.mjs, menu-contracts.mjs |

### Границы, которые нельзя нарушать

- Classic scripts без bundler; порядок загрузки в index.html и scripts/validate-structure.mjs. Чистые правила CommonJS-testable; без новых глобалов ради механического переноса.
- Корзина: createShopCart — единственная Map/версия, runtime проверяет актуальность и делает commit, DOM отображает/вызывает операции. GPS не считывает выбор цели из DOM.
- AI: visitSpawnCandidates отвечает за порядок RNG/fallback, rollBoarStats — числа; world/scratch Vector3/occupancy/scene остаются runtime. createBoarMesh возвращает ссылки, но не регистрирует актёра.
- Combat: processPelletContacts — порядок событий, runtime — очередь, raycast, resweep, эффекты; reloadCueNames — только пороги, playback и state mutation в runtime. Не менять RNG, таймеры, последовательность наград и эффекты.
- RF06: pure numeric kernels в geometry.js, speed/lock intent в player-rules.js. Полная камера R88 FAIL на seed 123456789 и 42; scoped core PASS не равен полной приёмке. Изолированный B (head z −0.20) full camera PASS на обоих seed, но boar-visual FAIL; RF06 BLOCKED, рабочая R88 не изменена. B2 pitch ±.20/±.40 rejected (best 51/240 eye). B3 fixed target +.40: 45/240 eye, 45 conflicts, head weight=1 on violating front faces; lag alone insufficient. On return to R02: bounded head-height feasibility diagnostic or separately approved A; no repeated pitch sweep. История и артефакты: ROADMAP/NEXT_SESSION.

**Текущая очередь:** Owner-approved order: RF07 → RF08 → RF09 → RF06/R02 → RF10. RF06 remains BLOCKED (deferred R02, B4 only on return; A not approved), no weakened gate. Independent scope only; compare affected baseline; RF10 requires RF06 full two-seed camera and adjacent gates. Progress 5/10 (50%).

### Как менять игру без повторения прошлых ошибок

Начинайте с конкретного действия игрока. Запишите исходные условия, на что игрок нажимает, какой результат он должен увидеть и что должно остаться прежним. Выберите подходящую строку ниже и один соседний сценарий. Номера ревизий помогают найти примеры в [истории изменений](../CHANGELOG.md). Текущие правила сверяйте по исходникам.

| Что меняется | Как поймать ошибку до передачи |
|---|---|
| Закрытие вкладки во время охоты | См. game/runtime.js (confirmHuntExit, pauseForBrowser, resetCombatInput) и ui/menu-controller.js (isOpera, showOperaNotice). В Opera с жестами откройте локальный index.html в отдельном профиле. Удерживайте W и Shift, нажмите ПКМ и ЛКМ. Проведите мышью вниз, затем вправо, отпустите кнопки. Отмените выход. Свободным курсором откройте «Как отключить жесты», увеличьте снимок и продолжите ту же охоту. Проверьте бег, огонь и прицел. В обычном окне Opera с выключенными жестами повторите движение без паузы. После Esc выход свободный. Чистый профиль без дополнительных обработчиков beforeunload важен для проверки. |
| Меч и мастерская | Проверьте последний патрон, слоты 1, 2 и 0, GPS, паузу и смену оружия во время замаха, укрытие, повторную установку и две цели. Сравните руку в момент контакта и возврата при 16∶9 и 4∶3. См. [sword.cjs](../tests/sword.cjs). |
| Стрельба и прицел (R125–R127) | У стены сравните направление ствола до отдачи, трассер и след попадания. Повторите вплотную к стене, при повороте камеры и с прицелом. У «Егеря» проверьте отдельно ось дробового залпа и одиночную пулю. У АКМ и «Бизона» удерживайте огонь при входе в прицел и после отпускания ПКМ, затем смените слот. См. [hip-fire.cjs](../tests/hip-fire.cjs). |
| Модули и умения (R127) | Для одного и того же комплекта сопоставьте фактический выстрел, карточку магазина, HUD и доступные приёмы. Снимите и снова установите модуль. Пример общей функции для характеристик патрона — `shotgunLoad`. Для проверки «Отпора» сравните дробь и пулю. |
| Опыт и награды | Посчитайте один пример вручную. Разделите опыт за добычу, контракт, очки и деньги. Сравните личное убийство, помощь охране и добычу одной охраны. Проверьте уровень за единицу опыта до порога, ровно на пороге и после него. Повторите с контрактом, живым боссом, паузой и гибелью. Рядом с [lifecycle-browser.mjs](../tests/lifecycle-browser.mjs) проверьте ожидания [shop-guards.cjs](../tests/shop-guards.cjs). |
| Карта, звери и столкновения (R95–R96, R123–R124) | У границы суши сравните точку установки ловушки и расход запаса. На склоне проверьте высоту попадания. У двери сравните положение морды и момент удара. Для стопки туш уберите нижнюю опору. Дальний лес проверьте в движении, в дождь и через оптику, затем срубите дерево и повторите ракурс. |
| Первый выстрел и производительность (R105, R129) | Сравните первый вход в оптику и первый залп у магазина сразу после старта с повтором в той же сцене. Зафиксируйте графическое устройство, качество, погоду, маршрут и худший кадр. Прогретая сцена может скрывать задержку подготовки шейдеров. Сверьте вспышки и вид через линзу. См. [диагностику](PERFORMANCE_DIAGNOSTICS.md). |
| Меню и обучение | Откройте «Об игре и обучение» из главного меню и с паузы. Проверьте RU и EN, переназначенную клавишу, узкое и низкое окно. Найдите приём внутри свёрнутой группы, закройте через Esc и проверьте возврат фокуса. Из паузы игрок должен вернуться к той же охоте. Цены, награды и клавиши берите из игровых правил. См. [mastery-browser.mjs](../tests/mastery-browser.mjs). |
| Управление и сохранения (R127) | После переназначения правого Shift проверьте обе клавиши по отдельности. В изолированном профиле смоделируйте отказ записи результатов, затем повторите сохранение. Убедитесь, что охота записана один раз, лучший рекорд сохранён, повреждённая запись не затёрта. См. [hunt-regressions.cjs](../tests/hunt-regressions.cjs). |

Если проверка упала, сохраните исходный пример и найдите момент расхождения. Исправляйте владельца правила. При изменении баланса пересчитайте ожидания тестов от согласованных значений. После исправления повторите тот же сценарий и соседнюю проверку. Сверьте установленную копию с проверенной. В отчёте различайте автоматическую проверку, настоящую игру мышью и публикацию на сайте.

## 3. Не читать по умолчанию

node_modules, .git, qa-output, art-source, Audio, скриншоты, историю CHANGELOG/NEXT_SESSION/ROADMAP. Packed assets: guard-mesh, forest-boar, forest-boulder, view-sleeve, arsenal, eger, bizon, sobol, akm, taiga, grom, sled, krot, surface-impact-atlas-local. Для геометрии читать генератор scripts/build-*.py и визуального владельца. В R88 runtime 4832 строки; открывайте диапазон вокруг символа, не весь файл.

## 4. Проверки

```sh
node scripts/validate-structure.mjs
node tests/contracts.mjs
node tests/mastery.mjs
node tests/workshop.mjs
node tests/stashes.mjs
node tests/guard-contracts.mjs
node tests/scenarios.mjs
node tests/menu-contracts.mjs
node tests/code-map-contracts.mjs
```

Для проверки охоты выполните `npm run test:browser -- --field`. Набор `tests/field-browser.mjs` входит в полный запуск и проверяет стрельбу, карту и берег через `coast-browser.cjs`. Сценарий `hunt-regressions.cjs` проверяет также управление, мастерство, магазин, установку ловушек, возврат стрел и повтор сохранения при отказе хранилища.

Browser: npm run test:browser -- --<selector>; реальные селекторы в scripts/run-browser-qa.mjs. Full runner: npm run test:browser. На Windows доказанные opt-in профили D3D11 (проверять фактический renderer), отдельный QA_OUTPUT для каждого прогона:

| Suite | Переменные среды |
|---|---|
| lifecycle | FOREST_LIFECYCLE_HARDWARE=1, FOREST_LIFECYCLE_TIMING=1, FOREST_LIFECYCLE_MODE=all, FOREST_WORLD_SEED=123456789 |
| actor-camera / actor / spawn / world / knockback | FOREST_ACTOR_HARDWARE=1, FOREST_WORLD_SEED=123456789 |
| shop | SHOP_HARDWARE=1, SHOP_QA_SEED=123456789; SHOP_ITEMS_ONLY=1 для товаров, SHOP_CART_ONLY=1 для корзины; убрать ONLY для полного suite |
| progression | FOREST_PROGRESSION_HARDWARE=1, FOREST_WORLD_SEED=123456789 |

Не запускать тяжёлые suites параллельно; не менять assertions/timeout ради PASS. Headless не доказывает native input, физическую слышимость, естественную охоту или полную GPU-производительность. RF09: одинаковые задачи/диапазоны UTF-8 bytes до/после; байты не равны токенам. История R66–R77 и QA-ссылки — в NEXT_SESSION/ROADMAP, а не в карте.
