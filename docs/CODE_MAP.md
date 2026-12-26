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
| Инструкция покупки (R86–87) | ui/hud-model.js: createShopGuideState (entry, active timer, visibility); runtime: updateShopGuide, updateShopkeepers, shopInteractKey, SHOP_GUIDE_SECONDS; ui/game-locale.js: shopGuideTitle/Steps/KeyE/KeyF4; index.html: #shop-guide, #shop-interact, media queries | shop-browser.mjs (SHOP_ITEMS_ONLY=1) |
| GPS | ui/hud-model.js: selectNavigatorShop, buildNavigatorModel; runtime: equipGps, stowGps, updateNavigator, cycleNavigator; assets/navigator-visual.js | contracts.mjs, shop-browser.mjs, field-gear.cjs |
| AI/спавн | ai/config.js, ai/boar-brain.js: visitSpawnCandidates, rollBoarStats; runtime: Boar, findSafeSpawn, forestSpawn, spawnBoar, spawnBoss, moveBoarSafely | contracts.mjs, scenarios.mjs, spawn-integrity-browser.mjs, hunt-shore.cjs, actor-attack-exit-browser.mjs |
| Кабан: визуал/попадания | assets/boar-mesh.js: createBoarMesh; assets/boar-visual.js, boar-hit-effects.js, surface-impacts.js; runtime: сцена, жизнь актёра | boar-visual-browser.mjs, boar-support-browser.mjs, boar-relaxed-death-browser.mjs, death-blood-browser.mjs |
| Материалы и растительность | game/runtime.js (throughMaterial, sweepPellet), game/environment.js (foliageContact), game/weather.js (cutFoliage), assets/field-art.js, assets/surface-impacts.js | field-hits.cjs |
| Полёт ракеты | weapons/combat-rules.js (rocketTravel, rocketDrop), game/runtime.js (launchRocket, advanceRockets) | field-gear.cjs, field-hits.cjs, combat-browser.mjs |
| Урон, оружие, перезарядка | weapons/config.js, weapons/combat-rules.js: weaponFireGate, processPelletContacts, isStalePelletContact, reloadCueNames; runtime: shoot, traceShot, sweepPellet, advancePellets, resolveShot, advanceArrows, advanceRockets | contracts.mjs, scenarios.mjs, combat-browser.mjs, weapon-visual-browser.mjs |
| Ловушки, мины | weapons/combat-rules.js; runtime: sledPlacement, updateSledFocus, updateDeployables; assets/weapon-visual.js (sledArt/sledPickupArt), boar-visual.js, krot-effects.js; scripts/build-krot.py («Крот» без лимита и срока), scripts/build-sled.py (детальная геометрия, разделение перекрывающихся поверхностей) | contracts.mjs, boar-death-trap-browser.mjs, localization-browser.mjs |
| Игрок, столкновения, ввод | game/player-rules.js: playerMoveSpeed, pointerLockChangeIntent; weapons/geometry.js (pure sweep/support); runtime: updatePlayer, isBlocked, clipPlayerKnockback, firstObstacleHit, playerTakeDmg | contracts.mjs, world-integrity-browser.mjs, knockback-integrity-browser.mjs, actor-camera-integrity-browser.mjs, pointer-lock-browser.mjs |
| Деревья / индекс | game/tree-spatial-index.js; runtime: Three.js коллайдеры, правила столкновения | contracts.mjs, world-integrity-browser.mjs |
| XP и награды | game/progression.js (`advanceXpState`, `killPoints`, `killStreakPoints`, `killXpReward`), runtime (`registerKill`, `grantXP`, `completeContract`, `updateHUD`) | contracts.mjs, progression-browser.mjs, lifecycle-browser.mjs |
| Приёмы и мастерство | game/mastery.js (`levelOptions`, `evolutionOptions`, `learn`, `wound`, `hit`), game/hunt-field.js (`createHuntField`), runtime (`showUpgradeMenu`, `claimHuntOption`), ui/mastery.js (`card`, `guide`, `log`) | mastery.mjs, menu-browser.mjs с mastery-browser.mjs |
| Мастерская | game/progression.js (GEAR, moduleStats, applyGear), ui/shop-catalog.js, game/runtime.js (completeShopPurchase, sellShopItem) | mastery.mjs, mastery-browser.mjs, shop-browser.mjs, field-gear.cjs |
| Язык и полный экран | ui/menu-controller.js (`chooseLanguage`, `applyPrefs`), ui/menu-locale.js, runtime (`applyGameLanguage`, `updateFullscreenButtons`), styles/menu.css | menu-browser.mjs, localization-browser.mjs |
| Об игре и контакты | ui/field-guide.js (`fieldGuide`), ui/mastery.js (`guide`), ui/menu-controller.js (`open`, `contacts`), styles/menu.css | menu-browser.mjs с mastery-browser.mjs |
| Стоянки, вышки, колодцы, техника и обломки | game/field-sites.js (createFieldSites, collapse), assets/field-art.js (fieldKit, fracture), assets/field-timber.js (атлас), game/environment.js (openShaft, syncGroundTint), assets/terrain-detail.js (apply), game/runtime.js (useLadder, ramLookout, drinkWater, destroyScenery) | field-sites-browser.cjs, woodland-contracts.mjs, weather-contracts.mjs |
| Хвойные деревья | game/environment.js (tieredCrown, createCrownTiles, crownSlice, treeSection, fellTree), assets/conifer-shoot.js (встроенный WebP побега), game/runtime.js (firstObstacleHit, destroyScenery) | vegetation-visual-browser.mjs, combat-browser.mjs, performance-input-browser.mjs, gpu-performance-browser.mjs |
| Лес и подлесок | game/environment.js (woodlandFloor, createGrassTiles, createFernTiles, cullWoodland, pressGrass, деревья и коллизии), assets/woodland.js (specimen, clump, dressGrass), game/weather.js (bendGrass, windMaterial) | vegetation-visual-browser.mjs, world-integrity-browser.mjs, boar-death-trap-browser.mjs |
| Рельеф и почва | game/environment.js (groundHeight), assets/woodland.js (habitat и soil, общая карта подлеска, тропы и контактного затенения), assets/terrain-detail.js (листья, гравий, ветки), assets/surface-materials.js (кора, камни, влажность) | woodland-contracts.mjs, terrain-visual-browser.mjs, materials-visual-browser.mjs |
| Побережье, лёд и утопление | game/coast.js (createShore, createCoast, createIce, SEA_LEVEL, ICE_LEVEL), game/environment.js (groundHeight, groundHitDistance), game/weather.js (configure), game/weather-fx.js (skyRadiance), game/player-rules.js (stepBreath, wadingSpeed), game/runtime.js (playerSweep, updateBreathing, shotSpray), audio/audio-system.js (updateNature) | coast-contracts.mjs, coast-browser.cjs, hunt-shore.cjs, boar-support-browser.mjs, knockback-temporal-browser.mjs |
| Исходники леса | scripts/build-understory.py → art-source/understory.blend и src/assets/understory.js. В src/assets/forest-soil.js упакованы локальные карты WebP с [Poly Haven](https://polyhaven.com/en/license) (CC0), адреса семи наборов указаны в заголовках пакета. В картах рельефа почвы RG хранит XY нормали, B — шероховатость. | node tests/woodland-contracts.mjs |
| Погода, свет, FX | game/weather.js (createWeatherFront, configure, update), game/weather-fx.js (weatherSky, createWeatherEffects, dripEdges), game/runtime.js (updateShopVisuals), audio/audio-system.js (updateNature), ui/menu-controller.js (weatherSettings), game/volumetric.js, game/post-processing.js, assets/muzzle-volume.js, surface-impacts.js | weather-contracts.mjs, hunt-shore.cjs, weather-visual-browser.mjs, volumetric-visual-browser.mjs, post-processing-visual-browser.mjs, fx-terrain-integrity-browser.mjs |
| Локальная Three.js r128, очередь шейдеров | vendor/three-r128.js: prepareForestPrograms, cancelForestPrograms, includeForestActors. Вызов из game/runtime.js: FX.prepareEffects | forest-shader-browser.mjs, cold-start-browser.mjs, ultra-graphics-browser.mjs |
| FPS, качество, DPR/тени и ввод | game/performance.js: graphicsProfile, graphicsPixelRatio, applyRendererViewport, applySunShadowBudget, mouseLookDelta, playerHorizontalBasis, frame diagnostics; game/environment.js: applyVisualBudget, stable crown profiles; runtime: input, frame instrumentation | contracts.mjs, performance-browser.mjs, performance-input-contracts.mjs, performance-input-browser.mjs, gpu-performance-browser.mjs |
| Модели оружия, руки, оптика | assets/weapon-visual.js, assets/weapon-texture-patterns.js (чистые fillWeaponSurfacePixels/fillWalnutPixels/fillTaigaPixels), assets/taiga-optic.js, assets/grom-effects.js; генераторы scripts/build-*.py | weapon-visual-browser.mjs, model-animation-visual-browser.mjs |
| Звук / голос | audio/audio-system.js (playField, updateNature), audio/field-sounds.js, audio/shop-voice.js, game/runtime.js (snd, updatePlayer) | field-audio.cjs через coast-browser.cjs, audio-browser.mjs, shop-browser.mjs |
| Меню, HUD, RU/EN, настройки | ui/hud-model.js, game-locale.js, menu-controller.js, menu-locale.js, dom-cache.js, game/runtime.js (updateHUD, updateSlots), styles/menu.css, styles/hud.css, assets/hud-icons/, index.html | contracts.mjs, menu-contracts.mjs, localization-browser.mjs, menu-browser.mjs, natural-hunt.mjs |
| Lifecycle, кэш, сохранения, RNG | game/runtime.js: init, setPaused, initSettingsControls; game/runtime-cache.js, game/offline-worker.js (сборка scripts/build-ucoz.cjs), core/storage.js, core/seeded-rng.js | offline-browser.mjs, cold-start-browser.mjs, lifecycle-browser.mjs, scenarios.mjs, menu-contracts.mjs |

### Границы, которые нельзя нарушать

- Classic scripts без bundler; порядок загрузки в index.html и scripts/validate-structure.mjs. Чистые правила CommonJS-testable; без новых глобалов ради механического переноса.
- Корзина: createShopCart — единственная Map/версия, runtime проверяет актуальность и делает commit, DOM отображает/вызывает операции. GPS не считывает выбор цели из DOM.
- AI: visitSpawnCandidates отвечает за порядок RNG/fallback, rollBoarStats — числа; world/scratch Vector3/occupancy/scene остаются runtime. createBoarMesh возвращает ссылки, но не регистрирует актёра.
- Combat: processPelletContacts — порядок событий, runtime — очередь, raycast, resweep, эффекты; reloadCueNames — только пороги, playback и state mutation в runtime. Не менять RNG, таймеры, последовательность наград и эффекты.
- RF06: pure numeric kernels в geometry.js, speed/lock intent в player-rules.js. Полная камера R88 FAIL на seed 123456789 и 42; scoped core PASS не равен полной приёмке. Изолированный B (head z −0.20) full camera PASS на обоих seed, но boar-visual FAIL; RF06 BLOCKED, рабочая R88 не изменена. B2 pitch ±.20/±.40 rejected (best 51/240 eye). B3 fixed target +.40: 45/240 eye, 45 conflicts, head weight=1 on violating front faces; lag alone insufficient. On return to R02: bounded head-height feasibility diagnostic or separately approved A; no repeated pitch sweep. История и артефакты: ROADMAP/NEXT_SESSION.

**Текущая очередь:** Owner-approved order: RF07 → RF08 → RF09 → RF06/R02 → RF10. RF06 remains BLOCKED (deferred R02, B4 only on return; A not approved), no weakened gate. Independent scope only; compare affected baseline; RF10 requires RF06 full two-seed camera and adjacent gates. Progress 5/10 (50%).

## 3. Не читать по умолчанию

node_modules, .git, qa-output, art-source, Audio, скриншоты, историю CHANGELOG/NEXT_SESSION/ROADMAP. Packed assets: forest-boar, forest-boulder, view-sleeve, arsenal, eger, bizon, sobol, akm, taiga, grom, sled, krot, surface-impact-atlas-local. Для геометрии читать генератор scripts/build-*.py и визуального владельца. В R88 runtime 4832 строки; открывайте диапазон вокруг символа, не весь файл.

## 4. Проверки

```sh
node scripts/validate-structure.mjs
node tests/contracts.mjs
node tests/mastery.mjs
node tests/scenarios.mjs
node tests/menu-contracts.mjs
node tests/code-map-contracts.mjs
```

Browser: npm run test:browser -- --<selector>; реальные селекторы в scripts/run-browser-qa.mjs. Full runner: npm run test:browser. На Windows доказанные opt-in профили D3D11 (проверять фактический renderer), отдельный QA_OUTPUT для каждого прогона:

| Suite | Переменные среды |
|---|---|
| lifecycle | FOREST_LIFECYCLE_HARDWARE=1, FOREST_LIFECYCLE_TIMING=1, FOREST_LIFECYCLE_MODE=all, FOREST_WORLD_SEED=123456789 |
| actor-camera / actor / spawn / world / knockback | FOREST_ACTOR_HARDWARE=1, FOREST_WORLD_SEED=123456789 |
| shop | SHOP_HARDWARE=1, SHOP_QA_SEED=123456789; SHOP_ITEMS_ONLY=1 для товаров, SHOP_CART_ONLY=1 для корзины; убрать ONLY для полного suite |
| progression | FOREST_PROGRESSION_HARDWARE=1, FOREST_WORLD_SEED=123456789 |

Не запускать тяжёлые suites параллельно; не менять assertions/timeout ради PASS. Headless не доказывает native input, физическую слышимость, естественную охоту или полную GPU-производительность. RF09: одинаковые задачи/диапазоны UTF-8 bytes до/после; байты не равны токенам. История R66–R77 и QA-ссылки — в NEXT_SESSION/ROADMAP, а не в карте.
