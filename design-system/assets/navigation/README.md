# IRON Cut v0.3 / Soft Cut Kettlebell

Канонический набор: Home (дом), Workouts (гиря), Progress (три столбца), Settings (два регулятора). Восемь оригинальных SVG — active/inactive. Шесть файлов Home/Progress/Settings сохранены из принятого Cut v0.2, гиря — выбранный Soft Cut v0.3. Исходные title у сохранённых файлов намеренно не переписаны.

Поле 24×24, навигация 28 CSS px, currentColor и прозрачные просветы, без фильтров/градиентов. Состояния не получают разных scale/translate. Геометрия логотипа B2 Cut не меняется. SHA-256 файлов — `assets.json`.

`components/navigation-icons.js` содержит inline-содержимое этих же файлов без standalone title/role. Автоматический тест сверяет все восемь контуров и контрольные суммы. Именем управляет ссылка: русское aria-label и aria-current, SVG скрыт от accessibility tree. В тёмной теме выбор лаймовый, в светлой графитовый; заполнение меняется вместе с цветом.

Стекло применяется к оболочке панели и не входит в SVG. Каталог: `../../catalog/navigation.html`.
