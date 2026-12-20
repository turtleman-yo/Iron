# Дизайн-токены

Единственный источник значений — [`../tokens/tokens.css`](../tokens/tokens.css). [`../tokens/index.css`](../tokens/index.css) подключает его и локальные `@font-face` из `fonts.css`. Витрина и компоненты используют одни и те же файлы; инспектор токенов и CSS для скачивания читают этот источник напрямую.

## Семейства

| Семейство | Назначение |
| --- | --- |
| `--font-interface`, `--font-numeric` | Manrope / IBM Plex Sans |
| `--font-size-*`, `--line-height-*`, `--font-weight-*` | Типографическая шкала и режимы 14/16 px |
| `--space-*` | Сетка и семантические отступы |
| `--radius-card`, `--radius-button`, `--radius-small` | Геометрия 14/14/8 px |
| `--size-primary-button`, `--size-touch-target`, `--size-input` | Высота и минимальные области управления |
| `--color-background-canvas/surface/elevated` | Нейтральные базовые поверхности |
| `--color-text-primary/secondary/tertiary` | Иерархия читаемого текста |
| `--color-action-*`, `--color-text-accent`, `--color-background-accent` | Брендовая команда и активный выбор |
| `--color-text-success/warning/danger` | Текст и значки результата |
| `--color-background-success/warning/danger` | Фон результата |
| `--color-border-success/warning/danger` | Границы результата |
| `--color-focus-ring`, `--color-chart-*`, `--color-overlay` | Фокус, графики и модальные слои |

Базовая тема задаётся `:root`, светлая — `[data-theme="light"]`. Режим `[data-text-size="16"]` меняет кегль и строку основного текста; числовые показатели и вспомогательные подписи не масштабируются этим переключателем.

## Семантические роли

Success означает выполненный подход, полное выполнение или успешное действие. Warning — боль и пропуск из-за боли. Danger — ошибки чтения, записи и валидации. «В процессе», выбранный раздел и работающий таймер — активное состояние с брендовым акцентом, не success.

Роли независимы от брендового Lime в обеих темах. Hover и pressed должны сохранять смысл роли. Цвет всегда сопровождается текстом, доступным именем или подписью статуса.

Не копировать значения в каталог, отдельные компоненты или JavaScript. Визуальные изменения выполняются в каноническом CSS в рамках согласованной задачи и проверяются на обеих темах и мобильных размерах.

## Calm UI

`--color-border-subtle` — слабая граница карточек, без изменения обязательной сильной границы полей. `--color-background-glass`, `--color-glass-rim/highlight/reflection/shadow`, `--size-glass-blur` — общий материал панелей. `--radius-navigation` = 28 px относится только к оболочке nav, `--size-navigation-icon` = 28 px — к её SVG. Светлая палитра Neutral Light заменяет раннюю Acid Light; success/warning/danger остаются независимыми. Карточки/кнопки 14 px, малые элементы 8 px.
