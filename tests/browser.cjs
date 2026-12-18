/* ЛР7: реальные события интерфейса и сохранность данных после reload. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve.cjs');

const output = process.env.REPORT_DIR || path.join(__dirname, 'artifacts');
const results = [];
const errors = [];
const key = 'nasvyazi.lab7.v1';

(async () => {
  await fs.mkdir(output, { recursive: true });
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE_PATH
      ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH }
      : {}),
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
    locale: 'ru-RU',
    timezoneId: 'Europe/Minsk',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const ready = () => page.waitForSelector('body[data-ready="true"]');
  const reload = async () => {
    await page.reload();
    await ready();
  };
  const nav = async (section) => {
    await page.evaluate((hash) => {
      location.hash = hash;
    }, section);
  };
  const form = (name) => page.locator(`form[data-form="${name}"]`);
  const submit = (name) => form(name).locator('button[type="submit"]').click();
  const snapshot = () =>
    page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
  const shot = (name, selector) =>
    selector
      ? page
          .locator(selector)
          .screenshot({ path: path.join(output, `${name}.png`), animations: 'disabled' })
      : page.screenshot({
          path: path.join(output, `${name}.png`),
          fullPage: true,
          animations: 'disabled',
        });
  async function login(loginName = 'danila.b', password = 'Lab7Demo22!') {
    if (await page.locator('#logout').isVisible()) await page.locator('#logout').click();
    await nav('login');
    await form('login').locator('[name="login"]').fill(loginName);
    await form('login').locator('[name="password"]').fill(password);
    await submit('login');
    await page.waitForFunction(() => Boolean(Messenger.getState().user));
  }
  async function filterText(description) {
    await nav('chat');
    await form('filter').locator('[name="description"]').fill(description);
    await submit('filter');
  }
  async function check(name, run) {
    try {
      await run();
      results.push({ test: name, passed: true });
    } catch (error) {
      results.push({ test: name, passed: false, error: error.message });
    }
  }

  try {
    await page.goto(origin);
    await ready();
    results.push(
      ...(await page.evaluate(() =>
        MessengerDemo.runCollectionTests().map((result) => ({ ...result, category: 'collection' })),
      )),
    );
    await check('Начальное заполнение только пустого хранилища и гостевой режим', async () => {
      const state = await snapshot();
      assert.equal(state.messages.length, 24);
      assert.equal(state.sessionUserId, null);
      assert.equal(await page.locator('#current-user').innerText(), 'Гость');
      assert.equal(state.credentials.length, state.users.length);
      assert.equal(Object.hasOwn(state.users[0], 'password'), false);
      await shot('01-login', '[data-form="login"]');
    });
    await check('Неверный пароль не создаёт сеанс', async () => {
      await form('login').locator('[name="login"]').fill('danila.b');
      await form('login').locator('[name="password"]').fill('wrong-password');
      await submit('login');
      await page.waitForFunction(() =>
        document.getElementById('notice').textContent.includes('Неверный логин'),
      );
      assert.equal((await snapshot()).sessionUserId, null);
    });
    await check('Вход по submit с клавиатуры', async () => {
      await form('login').locator('[name="password"]').fill('Lab7Demo22!');
      await form('login').locator('[name="password"]').press('Enter');
      await page.waitForFunction(() => Messenger.getState().user?.id === 'u1');
      assert.equal((await snapshot()).sessionUserId, 'u1');
    });
    await check('Делегированный переход в чат и первые 10 элементов', async () => {
      await page.locator('#chat-list [data-chat-id="c1"]').click();
      assert.equal(await page.locator('#messages article').count(), 10);
      assert.equal(await page.locator('#messages [data-action="edit"]').count(), 5);
      assert.equal(await page.locator('#messages article[data-id="1"] button').count(), 0);
      await shot('02-chat');
    });
    await check('Кнопка подгружает следующие 10 без потери предыдущих', async () => {
      await page.locator('[data-action="load-more"]').click();
      assert.equal(await page.locator('#messages article').count(), 20);
      assert.equal(await page.locator('#messages article').first().getAttribute('data-id'), '1');
      assert.equal(await page.locator('[data-action="load-more"]').isVisible(), false);
      await shot('03-pagination', '#pagination');
      await page.locator('[data-action="first-page"]').click();
      assert.equal(await page.locator('#messages article').count(), 10);
    });
    await check('Форма фильтра по автору и тексту', async () => {
      await form('filter').locator('[name="description"]').fill('Привет');
      await form('filter').locator('[name="author"]').selectOption('anna.k');
      await submit('filter');
      assert.equal(await page.locator('#messages article').count(), 1);
      assert.equal(await page.locator('#messages article').getAttribute('data-id'), '1');
      await shot('04-filter');
    });
    await check('Проверка интервала дат и сортировки', async () => {
      await page.locator('[data-action="reset-filter"]').click();
      await form('filter').locator('[name="dateFrom"]').fill('2026-12-15');
      await form('filter').locator('[name="dateTo"]').fill('2026-12-14');
      await submit('filter');
      assert.match(await page.locator('#notice').innerText(), /не может быть позже/);
      await form('filter').locator('[name="dateFrom"]').fill('2026-12-14');
      await form('filter').locator('[name="sortBy"]').selectOption('createdAt');
      await form('filter').locator('[name="order"]').selectOption('desc');
      await submit('filter');
      assert.equal(await page.locator('#messages article').first().getAttribute('data-id'), '20');
      await page.locator('[data-action="reset-filter"]').click();
    });
    let messageId;
    await check('Отправка формы с реальным файлом', async () => {
      await form('send').locator('[name="description"]').fill('Сообщение ЛР7 с сохранением');
      await form('send')
        .locator('[name="attachments"]')
        .setInputFiles({
          name: 'Заметка.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Данные вложения ЛР7', 'utf8'),
        });
      await submit('send');
      await page.waitForSelector('#messages .attachment a[download]');
      const row = page
        .locator('#messages article')
        .filter({ hasText: 'Сообщение ЛР7 с сохранением' });
      messageId = await row.getAttribute('data-id');
      assert.ok(messageId);
      assert.equal(await form('send').locator('[name="description"]').inputValue(), '');
      const stored = (await snapshot()).messages.find((message) => message.id === messageId);
      assert.ok(stored.attachments[0].dataUrl.startsWith('data:text/plain;base64,'));
      await shot('05-sent');
    });
    await check('Сообщение вложение сеанс и Date восстанавливаются после reload', async () => {
      await reload();
      assert.match(await page.locator('#current-user').innerText(), /Данила/);
      assert.equal(
        await page.evaluate((id) => Messenger.getObj(id).createdAt instanceof Date, messageId),
        true,
      );
      await filterText('Сообщение ЛР7');
      assert.equal(await page.locator('#messages article').count(), 1);
      assert.equal(
        await page.locator('#messages a[download]').getAttribute('download'),
        'Заметка.txt',
      );
      await shot('06-restored');
    });
    await check('Скачивание восстановленного вложения сохраняет исходные байты', async () => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#messages a[download]').click(),
      ]);
      const downloaded = path.join(output, 'downloaded-attachment.txt');
      await download.saveAs(downloaded);
      assert.equal(await fs.readFile(downloaded, 'utf8'), 'Данные вложения ЛР7');
    });
    await check('Делегированное редактирование нового сообщения через диалог', async () => {
      await page.locator('#messages [data-action="edit"]').click();
      await form('edit').locator('[name="description"]').fill('Сообщение ЛР7 после редактирования');
      await shot('07-edit', '#message-dialog');
      await submit('edit');
      assert.equal(await page.locator('#message-dialog').isVisible(), false);
      assert.match(
        await page.locator('#messages .message-text').innerText(),
        /после редактирования/,
      );
      await reload();
      await filterText('Сообщение ЛР7');
      assert.match(
        await page.locator('#messages .message-text').innerText(),
        /после редактирования/,
      );
    });
    await check('Удаление требует подтверждения и сохраняется после reload', async () => {
      await page.locator('#messages [data-action="delete"]').click();
      await page.locator('#delete-dialog [data-action="close-dialog"]').click();
      assert.equal(await page.locator('#messages article').count(), 1);
      await page.locator('#messages [data-action="delete"]').click();
      await shot('08-delete', '#delete-dialog');
      await submit('delete');
      assert.equal(await page.locator('#messages article').count(), 0);
      await reload();
      assert.equal(await page.evaluate((id) => Messenger.getObj(id), messageId), null);
    });
    await check('Пустой текст и слишком большой файл отклоняются', async () => {
      const before = (await snapshot()).messages.length;
      await form('send').locator('[name="description"]').fill('   ');
      await submit('send');
      assert.equal((await snapshot()).messages.length, before);
      await form('send').locator('[name="description"]').fill('Большое вложение');
      await form('send')
        .locator('[name="attachments"]')
        .setInputFiles({
          name: 'large.txt',
          mimeType: 'text/plain',
          buffer: Buffer.alloc(256 * 1024 + 1),
        });
      await submit('send');
      assert.match(await page.locator('#notice').innerText(), /256 КБ/);
      assert.equal((await snapshot()).messages.length, before);
      await form('send').evaluate((element) => element.reset());
    });
    await check('Небезопасный текст выводится как текст', async () => {
      await form('send')
        .locator('[name="description"]')
        .fill('<img src=x onerror="window.xss=true">');
      await submit('send');
      assert.equal(await page.locator('#messages img').count(), 0);
      assert.equal(await page.evaluate(() => Boolean(window.xss)), false);
    });
    await check('Добавление контакта по логину и отклонение дубля', async () => {
      await nav('contacts');
      await form('contact').locator('[name="query"]').fill('denis.o');
      await submit('contact');
      assert.equal(await page.locator('#contacts-list .person').count(), 4);
      await reload();
      assert.equal(await page.locator('#contacts-list .person').count(), 4);
      await form('contact').locator('[name="query"]').fill('denis.o');
      await submit('contact');
      assert.equal(await page.locator('#contacts-list .person').count(), 4);
      await shot('09-contacts', '#contacts');
    });
    await check('Контакт по телефону и ссылка набора номера', async () => {
      await form('contact').locator('[name="query"]').fill('+375296660077');
      await submit('contact');
      assert.equal(await page.locator('#contacts-list a[href="tel:+375296660077"]').count(), 1);
    });
    await check('Новый диалог и автоматическое добавление собеседника получателю', async () => {
      await form('find-user').locator('[name="query"]').fill('olga.s');
      await submit('find-user');
      await form('send').locator('[name="description"]').fill('Привет, Ольга!');
      await submit('send');
      assert.ok((await snapshot()).contacts.u4.includes('u1'));
      await login('olga.s');
      await nav('contacts');
      assert.match(await page.locator('#contacts-list').innerText(), /Данила/);
      await login();
    });
    await check('Группа создаётся через форму и восстанавливается после reload', async () => {
      await nav('group');
      await form('group').locator('[name="title"]').fill('Команда ЛР7');
      await form('group').locator('[value="u2"]').check();
      await submit('group');
      assert.match(await page.locator('#notice').innerText(), /минимум двух/);
      await form('group').locator('[value="u3"]').check();
      await submit('group');
      assert.equal(await page.locator('#chat-title').innerText(), 'Команда ЛР7');
      await form('send').locator('[name="description"]').fill('События и localStorage готовы');
      await submit('send');
      await reload();
      assert.equal(await page.locator('#chat-title').innerText(), 'Команда ЛР7');
      assert.equal(await page.locator('#messages article').count(), 1);
      await shot('10-group', '#chat');
    });
    await check('Журнал звонков сохраняется', async () => {
      await nav('calls');
      await form('call').locator('[name="recipientId"]').selectOption('u2');
      await form('call').locator('[name="duration"]').fill('75');
      await submit('call');
      assert.equal(await page.locator('#calls-list li').count(), 3);
      await reload();
      assert.match(await page.locator('#calls-list').innerText(), /75 сек/);
      await shot('11-calls', '#calls-list');
    });
    await check('Настройки формы сохраняются между перезагрузками', async () => {
      await nav('settings');
      await form('settings').locator('[name="compact"]').check();
      await form('settings').locator('[name="notifications"]').uncheck();
      await submit('settings');
      await reload();
      assert.equal(await form('settings').locator('[name="compact"]').isChecked(), true);
      assert.equal(await form('settings').locator('[name="notifications"]').isChecked(), false);
      assert.match(await page.locator('body').getAttribute('class'), /compact/);
      await shot('12-settings', '[data-form="settings"]');
    });
    await check('Выход завершает сохранённый сеанс', async () => {
      await page.locator('#logout').click();
      await reload();
      assert.equal((await snapshot()).sessionUserId, null);
      assert.equal(await page.locator('#current-user').innerText(), 'Гость');
    });
    await check('Регистрация из формы и вход после перезагрузки', async () => {
      const values = {
        fullName: 'Новый Пользователь',
        phone: '+375297770088',
        email: 'new7@example.com',
        login: 'new.user',
        password: 'StrongPass77!',
      };
      for (const [name, value] of Object.entries(values))
        await form('register').locator(`[name="${name}"]`).fill(value);
      await submit('register');
      await page.waitForFunction(() => Messenger.getState().user?.login === 'new.user');
      await reload();
      assert.match(await page.locator('#current-user').innerText(), /Новый Пользователь/);
      await login('new.user', 'StrongPass77!');
      const state = await snapshot();
      assert.equal(state.users.filter((user) => user.login === 'new.user').length, 1);
      assert.ok(state.credentials.find(([id]) => id === state.sessionUserId)[1].hash.length === 64);
    });
    await check('Обычный пользователь не получает административные действия', async () => {
      await nav('admin');
      assert.equal(await form('broadcast').isVisible(), false);
      assert.equal(await page.evaluate(() => Messenger.blockUser('u2')), false);
    });
    await check('Блокировка пользователя из динамического списка сохраняется', async () => {
      await login('admin');
      await nav('admin');
      await page.locator('#admin-content [data-user-id="u2"]').click();
      assert.equal((await snapshot()).users.find((user) => user.id === 'u2').blocked, true);
      await reload();
      assert.equal(
        await page.locator('#admin-content [data-user-id="u2"]').innerText(),
        'Разблокировать',
      );
    });
    await check('Рассылка и номер версии изменяются через submit', async () => {
      await form('broadcast')
        .locator('[name="description"]')
        .fill('ЛР7: данные сохранены на устройстве');
      await submit('broadcast');
      await form('version').locator('[name="version"]').fill('1.2');
      await submit('version');
      await reload();
      assert.equal((await snapshot()).version, '1.2');
      assert.equal((await snapshot()).notifications.length, 1);
      await shot('13-admin', '#admin-content');
    });
    await check('Заблокированная учётная запись не входит', async () => {
      await page.locator('#logout').click();
      await form('login').locator('[name="login"]').fill('anna.k');
      await form('login').locator('[name="password"]').fill('Lab7Demo22!');
      await submit('login');
      await page.waitForFunction(() =>
        document.getElementById('notice').textContent.includes('Неверный логин'),
      );
      assert.equal((await snapshot()).sessionUserId, null);
      await login();
    });
    await check('Настройка уведомлений управляет видимостью рассылки', async () => {
      await nav('settings');
      assert.equal(await page.locator('#notifications').isVisible(), false);
      await form('settings').locator('[name="notifications"]').check();
      await submit('settings');
      assert.equal(await page.locator('#notifications').isVisible(), true);
    });
    await check('Мобильная вёрстка основных разделов', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      for (const section of ['home', 'chat', 'contacts', 'calls', 'group', 'settings']) {
        await nav(section);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          section,
        );
      }
      await nav('chat');
      await shot('14-mobile');
      await page.setViewportSize({ width: 1440, height: 1100 });
    });

    const storageResults = await page.evaluate(() => {
      const rows = [];
      const source = localStorage.getItem(MessengerConfig.storageKey);
      function checkModel(name, test) {
        try {
          if (!test()) throw new Error('Проверка вернула false');
          rows.push({ test: name, passed: true, category: 'storage' });
        } catch (error) {
          rows.push({ test: name, passed: false, error: error.message, category: 'storage' });
        }
      }
      checkModel('restore вызывается один раз и восстанавливает Date', () => {
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        let reads = 0;
        const storage = {
          getItem() {
            reads += 1;
            return source;
          },
        };
        const first = model.restore(storage);
        model.restore(storage);
        return first && reads === 1 && model.messages.getObj('1').createdAt instanceof Date;
      });
      checkModel('Пустая сохранённая коллекция не заменяется исходными сообщениями', () => {
        const state = JSON.parse(source);
        state.messages = [];
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return model.restore({ getItem: () => JSON.stringify(state) }) && model.messages.size === 0;
      });
      checkModel('Повреждённый JSON не перезаписывается', () => {
        let writes = 0;
        const storage = {
          getItem: () => '{broken',
          setItem: () => {
            writes += 1;
          },
        };
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return (
          !model.restore(storage) &&
          !model.save(storage) &&
          writes === 0 &&
          model.messages.size === 24
        );
      });
      checkModel('Нарушенные связи отвергаются без частичного восстановления', () => {
        const state = JSON.parse(source);
        state.messages[0].chatId = 'missing';
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return (
          !model.restore({ getItem: () => JSON.stringify(state) }) &&
          model.messages.getObj('1').chatId === 'c1'
        );
      });
      checkModel('Неизвестная версия сохранения отвергается', () => {
        const state = JSON.parse(source);
        state.schemaVersion = 999;
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return !model.restore({ getItem: () => JSON.stringify(state) });
      });
      checkModel('Недопустимые даты отвергаются', () => {
        const state = JSON.parse(source);
        state.messages[0].createdAt = 'invalid';
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return !model.restore({ getItem: () => JSON.stringify(state) });
      });
      checkModel('Переполнение хранилища возвращает false и ошибку', () => {
        const model = new MessengerLab.MessengerModel(MessengerLab.createSeedData());
        return (
          !model.save({
            setItem() {
              throw new DOMException('Full', 'QuotaExceededError');
            },
          }) && Boolean(model.storageError)
        );
      });
      checkModel('JSON содержит ISO даты и не содержит открытых паролей', () => {
        const state = JSON.parse(source);
        return (
          typeof state.messages[0].createdAt === 'string' &&
          !source.includes('Lab7Demo22!') &&
          !source.includes('StrongPass77!')
        );
      });
      return rows;
    });
    results.push(...storageResults);
    await check('Отправка заблокированному адресату отклоняется', async () => {
      await page.locator('#chat-list [data-chat-id="c1"]').click();
      const before = (await snapshot()).messages.length;
      await form('send').locator('[name="description"]').fill('Недоступному адресату');
      await submit('send');
      assert.equal((await snapshot()).messages.length, before);
      assert.match(await page.locator('#notice').innerText(), /отклонено/);
    });
    await check('Ошибка сохранения показана в реальном интерфейсе', async () => {
      await page.locator('#chat-list [data-chat-id="c2"]').click();
      await page.evaluate(() => {
        window.originalSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function () {
          throw new DOMException('Full', 'QuotaExceededError');
        };
      });
      await form('send').locator('[name="description"]').fill('Проверка ошибки сохранения');
      await submit('send');
      assert.equal(await page.locator('#storage-warning').isVisible(), true);
      assert.match(await page.locator('#persistence-status').innerText(), /Не сохранено/);
      await page.evaluate(() => {
        Storage.prototype.setItem = window.originalSetItem;
      });
    });
    await check('Восстановление повреждённого сохранения не стирает исходный JSON', async () => {
      const isolated = await browser.newContext();
      const tab = await isolated.newPage();
      await tab.addInitScript(
        (storageKey) => localStorage.setItem(storageKey, '{broken-json'),
        key,
      );
      await tab.goto(origin);
      await tab.waitForSelector('body[data-ready="true"]');
      assert.equal(await tab.locator('#storage-warning').isVisible(), true);
      assert.equal(
        await tab.evaluate((storageKey) => localStorage.getItem(storageKey), key),
        '{broken-json',
      );
      await isolated.close();
    });
    await check('Ошибок JavaScript при пользовательских действиях нет', async () =>
      assert.deepEqual(errors, []),
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    const passed = results.filter((result) => result.passed).length;
    await fs.writeFile(
      path.join(output, 'test-results.json'),
      JSON.stringify({ passed, total: results.length, results, errors }, null, 2),
    );
    console.log(`${passed}/${results.length} проверок пройдено.`);
    for (const result of results.filter((result) => !result.passed))
      console.error(result.test, result.error);
    if (passed !== results.length) process.exitCode = 1;
  }
})();
