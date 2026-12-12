# Recovery v2: техника и правила отображения

Нагрузки и состав программы заданы пользователем. Это общая программа упражнений, не медицинское назначение. Она не предназначена для постановки диагноза или обещания лечебного эффекта. При боли следует прекратить упражнение и воспользоваться пропуском. Если допустимость конкретного движения неизвестна, её стоит обсудить со специалистом.

## Формат инструкций

Для каждого из 12 упражнений каталог содержит `technique` с четырьмя строками: `start` (исходное положение), `movement` (движение), `mistakes` (основные ошибки), `precautions` (предосторожности). Краткие описания доступны в нативном `<details>` с заголовком «Техника выполнения», по умолчанию свёрнутом. Раскрытие не создаёт и не изменяет сессию; при отметке подхода открытый раздел остаётся открытым.

Для собаки мордой вниз дополнительно хранится `warning`: опора на руки создаёт нагрузку на плечевые суставы и запястья. Предупреждение видно вне раскрываемого раздела. Описание допускает слегка согнутые колени и не требует прижимать пятки к полу. Основные положения движения сверены с [библиотекой упражнений ACE](https://www.acefitness.org/resources/everyone/exercise-library/18/downward-facing-dog/).

## Стороны и учёт подходов

`perSide: true` задан для открытой книги, мёртвого жука, подъёма прямой ноги, колена к стене и баланса на одной ноге. Повторы или секунды относятся к каждой стороне. Например, `2 × 8 на каждую сторону` означает два подхода, в каждом — восемь повторений слева и справа. В интерфейсе прямо указано: отметка подхода выполняется после обеих сторон. Самостоятельной отметки левой и правой стороны нет; приложение не проверяет физическое выполнение.

Один такой подход увеличивает счётчик на один. Полная программа содержит 24 подхода. Пропущенные подходы остаются отдельным статусом и не считаются выполненными.

## Совместимость

Новая программа имеет `version: 2`, ID `recovery` сохранён. Семь существующих ID упражнений не меняются; добавлены пять новых. В частности, `shoulder-external-rotation` сохранён, его новое название уточняет лёгкую резинку.

Новые сессии сохраняют свои `perSide`, копию `technique` и `warning`. Эти поля входят в защищённый снимок назначения. В существующих сессиях v1 они отсутствуют: чтение, продолжение и завершение не дописывают их, не меняют старые назначения и не добавляют упражнения. Старое занятие сохраняет семь упражнений, 14 подходов и пустой третий блок. Для его карточек раскрытие сообщает, что техника в этом занятии не задана. Общее предупреждение для собаки мордой вниз может отображаться из текущего каталога как мера безопасности, без изменения сохранённого объекта.

После завершения v1 следующее занятие создаётся по v2. Пока занятие v1 активно, команда начала продолжает его. Формат хранения и ключ LocalStorage остаются v1, миграций и удаления данных нет.

## Справочные источники

Описание техники составлено кратко своими словами. Ссылки служат справкой о положении тела и движении; они не подтверждают подбор всей программы для конкретного человека. Их назначения нагрузки, частота и клинические показания не переносятся в IRON.

| Упражнения | Источник техники |
| --- | --- |
| Лопаточные отжимания | [Cornell Health: Push-Up Plus](https://health.cornell.edu/services/physical-therapy-massage/pt-exercise-videos), [CUH NHS: scapular stabilisation](https://www.cuh.nhs.uk/patient-information/scapular-stabilisation-exercises/) |
| Кошка-корова | [Health and Wellbeing Queensland: cat and cow](https://hw.qld.gov.au/physical-activity/gentle-mobility-cat-and-cow/) |
| Втягивание подбородка | [Connecticut Children's: Cervical Retraction](https://www.connecticutchildrens.org/specialties-conditions/sports-medicine/home-exercise-programs/cervical-stretching-home-exercise-program) |
| Наружная ротация с резинкой | [NHS Scotland: shoulder rehabilitation, external rotation with resistance loop](https://rightdecisions.scot.nhs.uk/media/alqcguhk/shoulder-rehabilitation-exercises.pdf#page=70) |
| Открытая книга | [Leeds Teaching Hospitals NHS: Open book](https://www.leedsth.nhs.uk/patients/resources/physiotherapy-exercises-for-breast-pain-with-chest-wall-musculoskeletal-symptoms/) |
| Мёртвый жук | [NASM: Dead Bug](https://www.nasm.org/resource-center/exercise-library/dead-bug) |
| Собака мордой вниз | [ACE: Downward-facing Dog](https://www.acefitness.org/resources/everyone/exercise-library/18/downward-facing-dog/) |
| Ягодичный мостик | [Mayo Clinic: core-strength exercises, bridge](https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/core-strength/art-20546851) |
| Подъём прямой ноги | [South Tees Hospitals NHS: Straight leg raise](https://www.southtees.nhs.uk/resources/straight-leg-raise/) |
| Колено к стене | [OPAL NHS: Knee to wall stretch](https://www.opalreturntowork.nhs.uk/exercises/knee-to-wall-stretch/), [Plymouth Hospitals NHS: Knee to Wall Stretch](https://www.plymouthhospitals.nhs.uk/display-pil/pil-ankle-sprain-injury-3960/) |
| Баланс на одной ноге | [American Heart Association: Standing on One Foot](https://www.heart.org/en/health-topics/cardiac-rehab/getting-physically-active/strength-and-balance-exercises) |
| Подъём на носки | [AAOS: Foot and Ankle Conditioning Program](https://www.orthoinfo.org/bodypart/foot-ankle/foot-and-ankle-conditioning-program/) |

Дата проверки источников: 12 декабря 2026 года. Внешние источники не загружаются приложением; все инструкции входят в офлайн-оболочку.
