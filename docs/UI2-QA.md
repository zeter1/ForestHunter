# Forest Hunter UI 2.0 — проверка

Base: c44013725de1b7ba5abff5ccd5f56576fbd6d7d5; локальная ветка ui/forest-hunter-2.
Среда: Windows, Node.js 24.13.0, установленный Chrome через Playwright, localhost, WebGL/SwiftShader.

| Критерий | Результат | Класс доказательства |
|---|---|---|
| Структура проекта, JS syntax, gameplay contracts, replay scenarios | PASS | STATIC / SYNTHETIC |
| 18 отдельных SVG-иконок, локализация, нормализация настроек, лимит истории и рекорды | PASS | SYNTHETIC (menu-contracts.mjs) |
| Размеры 360×740, 390×844, 768×1024, 1280×720, 1920×1080, 3840×2160 | PASS | LIVE browser menu (горизонтальное переполнение, настройки, язык, контакты, клавиши, перезагрузка) |
| Запуск охоты, захват мыши, ввод переназначенной клавиши, пауза, блокировка сложности, отмена перезапуска | PASS | LIVE browser smoke |
| Обработка принудительного отказа Pointer Lock | PASS | SYNTHETIC browser negative |
| 5 карточек, блокировка раннего выбора, выбор клавиатурой, 18 SVG, итоговый экран, история и рекорд после перезагрузки | PASS | CONTROLLED RUNTIME FIXTURE |
| Полный естественный забег до босса, баланс, длительная GPU-нагрузка и прослушивание всех звуков | NOT_RUN | Требуется ручной gameplay-тест |

Команды: node scripts/validate-structure.mjs; node tests/contracts.mjs; node tests/scenarios.mjs; node tests/menu-contracts.mjs; node tests/menu-browser.mjs (с локальным HTTP-сервером и Playwright).

Скриншоты и browser-qa.log сохранены в соседней локальной папке QA-UI2. Демонстрационные данные теста изолированы в Playwright browser context, не записаны в профиль обычного браузера. Реальный игровой баланс не изменён; исправлен предсуществовавший вызов отсутствующей функции getBoarCap в spawnInitialBoars.

Ограничения: English охватывает меню, не все динамические HUD/контрактные строки. Игра остаётся ориентированной на ПК с мышью и клавиатурой. Не заявляется полный E2E геймплея или 4K GPU performance.
