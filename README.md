# На связи — АИС Обмен сообщениями

Лабораторная работа **6.a + 6.b**, вариант **22**, группа 7а.
JavaScript, ES6-классы, модель коллекции и DOM API. Интерфейс продолжает макет ЛР5.

## Запуск

Откройте `UI/index.html` в современном Chrome, Firefox или Safari.
Сервер, сборка и установка зависимостей для самого приложения не нужны.
Все данные находятся в памяти; перезагрузка восстанавливает исходное состояние.

**По заданию ЛР6.b обработчики событий ещё не требуются.** Кнопки отображают доступные
действия, а добавление, редактирование, удаление, фильтрация и переключение чатов
выполняются через модуль `Messenger` в консоли браузера. Ссылки разделов работают
обычным переходом по HTML-якорям. Обработчики кнопок относятся к следующей работе.
На Mac консоль Chrome открывается сочетанием **⌥⌘J**.

## Структура

```text
UI/
  index.html                Семантический каркас без объектов сообщений
  styles.css                Читаемые стили и адаптивная вёрстка
  js/
    config.js               Текущий пользователь, чат и размер страницы
    data.js                 24 сообщения, пользователи, чаты, контакты, звонки
    message-collection.js   Класс MessageCollection, валидация, CRUD и выборки
    messenger-model.js      Контакты, группы, настройки, регистрация, администрирование
    messenger-view.js       Класс MessengerView и безопасное построение DOM
    app.js                  Контроллер и глобальный модуль Messenger
    console-demo.js         Проверки коллекции в консоли
 tests/browser.cjs          Интеграционные проверки и скриншоты
```

Скрипты подключены через `defer` в порядке зависимостей. IIFE изолируют внутреннее
состояние. Имена `_objects`, `_matches` и другие обозначают приватные поля и методы
по соглашению из задания. Публичные методы возвращают копии объектов, Date и вложений.

## Данные и коллекция

Обязательные поля сообщения: `id`, `description` (1–199 символов), `createdAt` (`Date`),
`author` (логин), `chatId`, `recipientId` (строка либо `null` для группы), `attachments`
(массив `{ name, size, type }`). Необязательный `photoLink` — HTTP/HTTPS URL.
Идентификаторы уникальны; при редактировании `id`, `author`, `createdAt` неизменяемы.
Контроллер дополнительно запрещает перемещать существующее сообщение в другой чат.

```js
const collection = new MessengerLab.MessageCollection(MessengerLab.createSeedData().messages);
collection.getObjs(); // первые 10, по id по возрастанию
collection.getObjs(10, 10); // следующая страница
collection.getObjs(0, 10, { author: 'anna.k', sortBy: 'createdAt', order: 'desc' });
collection.getObjs(0, 10, {
  createdAt: { from: new Date('2026-12-14T14:00:00Z'), to: new Date('2026-12-14T14:10:00Z') },
});
```

Фильтры и сортировка поддерживают **все поля** сообщения. Строковое условие — поиск
подстроки без учёта регистра. Объект условия поддерживает `eq`, `contains`, `from`, `to`.
Вложения сопоставляются через JSON-представление; даты сравниваются как Date.
`sortBy` по умолчанию `id`, `order` — `asc`, допустимо `desc`.
В задании основной текст требует сортировку по id, а пример упоминает дату;
реализованы оба варианта, по умолчанию выбран id.

- `getObj(id)` возвращает копию сообщения или `null`.
- `validateObj(obj)` проверяет структуру и типы без изменения коллекции.
- `addObj`, `editObj`, `removeObj` возвращают `boolean`.
- `addAll(array)` возвращает массив отклонённых объектов; корректные добавляет.
- `clear()` очищает коллекцию, `size` возвращает размер.
- Некорректные параметры выборки и не-массив для `addAll` вызывают `TypeError`.
- Конструктор с невалидными исходными данными вызывает `TypeError`.

## Демонстрация ЛР6.b

Выполняйте команды по очереди после перезагрузки страницы:

```js
// Исходное отображение и пагинация.
Messenger.openChat('c1');
Messenger.showMessages({}, 0, 5);
Messenger.showMessages({}, 5, 5);

// Фильтрация и сортировка.
Messenger.showMessages({ author: 'anna.k', description: 'Привет' });
Messenger.showMessages({ sortBy: 'createdAt', order: 'desc' }, 0, 5);

// Добавление, редактирование и удаление с немедленным изменением DOM.
Messenger.showMessages({ id: { eq: 'demo-1' } });
Messenger.addObj({
  id: 'demo-1',
  description: 'Сообщение для демонстрации',
  createdAt: new Date(),
  author: 'danila.b',
  chatId: 'c1',
  recipientId: 'u2',
  attachments: [{ name: 'Задание.pdf', size: 2048, type: 'application/pdf' }],
});
Messenger.editObj('demo-1', { description: 'Исправленный текст' });
Messenger.removeObj('demo-1');

// Упрощённое создание сообщения от текущего пользователя.
Messenger.showMessages({});
Messenger.sendMessage('Новое сообщение');

// Ошибки и права: результаты false.
Messenger.editObj('1', { description: 'Чужое сообщение' });
Messenger.editObj('2', { author: 'anna.k' });
Messenger.sendMessage('x'.repeat(200));

// Гость и возврат к пользователю.
Messenger.setUser(null);
Messenger.sendMessage('Гостевое сообщение'); // false
Messenger.setUser('u1');
```

В `UI/js/config.js` можно установить `userId: null` для гостя по умолчанию.
`setUser` — намеренный переключатель состояния для демонстрации ЛР6, а не
механизм защищённой серверной авторизации. Пользователь `u6` — администратор.

## Индивидуальный вариант 22

```js
// Контакт можно добавить по логину или телефону.
Messenger.addContact('denis.o');
Messenger.addContact('+375296660077');
Messenger.getContacts();

// Получатель и отправитель автоматически становятся собеседниками
// после первого успешно добавленного сообщения в личный чат.
Messenger.startDirectChat('u4');
Messenger.sendMessage('Привет!');

// Группа: текущий пользователь и минимум два других участника.
Messenger.createGroup('Команда ЛР6', ['u2', 'u3']);
Messenger.sendMessage('Обсудим проект вместе');

// Настройки и запись о звонке.
Messenger.updateSettings({ notifications: false, compact: true });
Messenger.recordCall('u2', 75, 'completed');
Messenger.getState();

// Административные действия.
Messenger.setUser('u6');
Messenger.blockUser('u2');
Messenger.blockUser('u2', false);
Messenger.broadcast('Обновление приложения');
Messenger.broadcast('Рекламное сообщение', 'advertisement');
Messenger.updateVersion('1.1');
```

Регистрация и вход для созданной в текущем сеансе учётной записи:

```js
const account = await Messenger.registerUser({
  fullName: 'Новый Пользователь',
  phone: '+375297770088',
  email: 'new@example.com',
  login: 'new.user',
  password: 'StrongPass22!',
});
await Messenger.login('new.user', 'StrongPass22!');
```

Проверяются ФИО, международный формат телефона, email, логин и пароль от 8 символов.
Логин, телефон и email уникальны. Пароль не возвращается вместе с пользователем;
в памяти хранится PBKDF2-хеш с отдельной случайной солью. Исходные учебные пользователи
переключаются через `setUser`; пароли им не назначены.

Границы ЛР6: прикреплённые файлы представлены метаданными, звонок — записью в журнале,
рассылка — записью с отображением у пользователей, обновление — сменой номера версии.
Передача файлов, телефонная связь, рассылка через внешние сервисы, установка нового
кода и серверное хранение в эту работу не входят. Для программной регистрации
нужен доступный Web Crypto API (современный браузер, `file://` или `localhost`).

## Проверки

```js
MessengerDemo.runCollectionTests(); // console.table, отдельная коллекция без изменения приложения
```

Браузерные тесты используют Playwright только как инструмент разработки:

```bash
npm install
npx playwright install chromium
npm test
npm run format:check
```

Тесты проверяют валидацию и методы коллекции, реальные изменения DOM, права авторов,
гостя и администратора, фильтры, страницы, контакты, группы, звонки, настройки,
регистрацию и вход, отображение небезопасного текста и мобильную ширину.
Результаты и реальные скриншоты сохраняются в `tests/artifacts/`.

Для уже установленного Playwright можно задать `PLAYWRIGHT_MODULE` и
`BROWSER_EXECUTABLE_PATH`. Каталог снимков переопределяется через `REPORT_DIR`.

## Работа с GitHub

```bash
git status
git add .
git commit -m "Implement lab 6 messenger model and DOM views"
git push
```

## Отчёт

В `docs/` сохранён отчёт на 13 страницах с 9 скриншотами:

- [Редактируемый Word](docs/Отчет_ЛР6_Вариант_22.docx)
- [PDF для просмотра](docs/Отчет_ЛР6_Вариант_22.pdf)

Исходные скриншоты находятся в `docs/screenshots/`, результаты 51 проверки —
в `docs/test-results.json`.
