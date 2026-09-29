
-
Названия колонок можно поместить в "", иначе они будут приведены к lowercase;
unique ("B", "F", "W", "P") - будет следить, чтобы не повторялись комбинации значений при добавлении строки

create table mixes_catalog (
    id serial primary key,
    "B" numeric(4,1) not null,
    "F" integer not null,
    "W" integer not null,
    "P" integer not null,

    unique ("B", "F", "W", "P")
);

-
как работать с гео данными?
гемини предложил, потому что "легковесно, занимает ровно 8 байт, моментально маппится в number в JS.":
latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90.0 AND 90.0),
longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180.0 AND 180.0)

Почему бэкендер на Node.js обязан это понимать

    В JavaScript нет отдельных типов int, float, double:
    В JS тип number — это ровно 64-битное число с плавающей точкой (тот самый Double Precision).
    Любая переменная const lat = 55.753215; в Node.js хранится в памяти именно в формате IEEE 754.

    Как базы данных передают данные в код:

        Если в PostgreSQL ты сделаешь колонку NUMERIC(9, 6), Postgres будет считать это точным финансовым числом (arbitrary precision) и драйвер pg в Node.js вернет его как строку: "55.753215". Чтобы отдать координаты карте MapLibre, бэкендеру придется руками парсить строку: parseFloat(row.latitude).

        Если в PostgreSQL ты ставишь DOUBLE PRECISION, движок базы сохраняет 8-байтовое число, идентичное памяти процессора. Драйвер Node.js мгновенно отдает его как нативный JS number без лишних конвертаций, и координаты сразу готовы для математики и библиотек карт.

Что за 8, 16кб, что за плавающие точки. И не понял, откуда числа +-90 и +-180