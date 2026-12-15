/* Проверки модели и DOM в настоящем браузере. Запуск: npm test. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const output = process.env.REPORT_DIR || path.join(__dirname, 'artifacts');
const entry = pathToFileURL(path.resolve(__dirname, '../UI/index.html')).href;
const results = [];
const errors = [];

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE_PATH
      ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH }
      : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', (error) => errors.push(error.message));
  const reset = async () => {
    await page.goto(`${entry}#chat`);
    await page.reload();
  };
  const screenshot = (name) =>
    page.screenshot({
      path: path.join(output, `${name}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  async function check(name, run) {
    try {
      await run();
      results.push({ test: name, passed: true });
    } catch (error) {
      results.push({ test: name, passed: false, error: error.message });
    }
  }
  try {
    await reset();
    const collectionResults = await page.evaluate(() => MessengerDemo.runCollectionTests());
    results.push(...collectionResults.map((item) => ({ ...item, category: 'collection' })));

    await check('DOM: сообщения и права автора', async () => {
      assert.equal(await page.locator('#messages article').count(), 10);
      assert.equal(await page.locator('#messages [data-action="edit"]').count(), 5);
      assert.equal(await page.locator('#messages [data-id="1"] button').count(), 0);
      await page.evaluate(() => Messenger.showMessages({}, 0, 3));
      await screenshot('01-messages');
    });
    await check('DOM: пагинация и сортировка', async () => {
      await page.evaluate(() =>
        Messenger.showMessages({ sortBy: 'createdAt', order: 'desc' }, 10, 5),
      );
      assert.equal(await page.locator('#messages article').first().getAttribute('data-id'), '10');
      assert.match(await page.locator('#pagination').innerText(), /Страница 3 из 4/);
    });
    await check('DOM: фильтр по автору и описанию', async () => {
      await page.evaluate(() =>
        Messenger.showMessages({ author: 'anna.k', description: 'Привет' }),
      );
      assert.equal(await page.locator('#messages article').count(), 1);
      assert.equal(await page.locator('#filter-description').inputValue(), 'Привет');
      assert.equal(await page.locator('#filter-author').inputValue(), 'anna.k');
      await screenshot('02-filter');
    });
    await check('DOM: пустая выборка', async () => {
      await page.evaluate(() => Messenger.showMessages({ description: 'несуществующий текст' }));
      assert.equal(await page.locator('#messages article').count(), 0);
      assert.match(await page.locator('#message-summary').innerText(), /из 0 сообщений/);
    });
    await check('DOM: добавление и вложение', async () => {
      const ok = await page.evaluate(() => {
        Messenger.showMessages({ description: 'Сообщение для отчёта' });
        return Messenger.addObj({
          id: 'report-1',
          description: 'Сообщение для отчёта: добавление через DOM API.',
          createdAt: new Date(),
          author: 'danila.b',
          chatId: 'c1',
          recipientId: 'u2',
          attachments: [{ name: 'Отчёт.pdf', size: 2048, type: 'application/pdf' }],
        });
      });
      assert.equal(ok, true);
      assert.equal(await page.locator('#messages article[data-id="report-1"]').count(), 1);
      assert.match(await page.locator('#messages .attachment').innerText(), /Отчёт.pdf/);
      await screenshot('03-added');
    });
    await check('DOM: редактирование обновляет текст', async () => {
      assert.equal(
        await page.evaluate(() =>
          Messenger.editObj('report-1', { description: 'Сообщение для отчёта: текст изменён.' }),
        ),
        true,
      );
      assert.equal(
        await page.locator('[data-id="report-1"] .message-text').innerText(),
        'Сообщение для отчёта: текст изменён.',
      );
      await screenshot('04-edited');
      await page
        .locator('#messages')
        .screenshot({ path: path.join(output, '04-edited-detail.png'), animations: 'disabled' });
    });
    await check('DOM: удаление убирает сообщение', async () => {
      assert.equal(await page.evaluate(() => Messenger.removeObj('report-1')), true);
      assert.equal(await page.locator('#messages article').count(), 0);
      assert.equal(await page.evaluate(() => Messenger.getObj('report-1')), null);
      await screenshot('05-deleted');
      await page
        .locator('#messages')
        .screenshot({ path: path.join(output, '05-deleted-detail.png'), animations: 'disabled' });
    });
    await check('Права: чужие сообщения и неизменяемые поля', async () => {
      assert.equal(
        await page.evaluate(() => Messenger.editObj('1', { description: 'Подмена' })),
        false,
      );
      assert.equal(await page.evaluate(() => Messenger.removeObj('1')), false);
      assert.equal(await page.evaluate(() => Messenger.editObj('2', { author: 'anna.k' })), false);
      assert.equal(await page.evaluate(() => Messenger.addObj({})), false);
      assert.equal(await page.evaluate(() => Messenger.addObj(null)), false);
    });
    await check('DOM: небезопасный текст не исполняется', async () => {
      await page.evaluate(() => {
        Messenger.showMessages({ description: '<img' });
        Messenger.sendMessage('<img src=x onerror="window.xss=true">');
      });
      assert.equal(await page.locator('#messages img').count(), 0);
      assert.equal(await page.evaluate(() => Boolean(window.xss)), false);
      assert.match(await page.locator('#messages .message-text').innerText(), /<img/);
    });
    await check('Права: гость не читает и не меняет переписку', async () => {
      await page.evaluate(() => Messenger.logout());
      assert.equal(await page.locator('#composer').isVisible(), false);
      assert.equal(await page.locator('#message-filters').isVisible(), false);
      assert.equal(await page.locator('#messages article').count(), 0);
      assert.equal(await page.locator('#guest-message').isVisible(), true);
      assert.equal(await page.evaluate(() => Messenger.sendMessage('x')), false);
      assert.deepEqual(await page.evaluate(() => Messenger.getObjs()), []);
      await screenshot('06-guest');
    });
    await check('Контакты: логин, телефон и защита от дублей', async () => {
      await page.evaluate(() => Messenger.setUser('u1'));
      assert.equal(await page.evaluate(() => Messenger.addContact('denis.o')), true);
      assert.equal(await page.evaluate(() => Messenger.addContact('+375295550066')), false);
      assert.equal(await page.evaluate(() => Messenger.addContact('unknown')), false);
      assert.equal(await page.evaluate(() => Messenger.addContact('danila.b')), false);
      assert.equal(await page.locator('#contacts-list .person').count(), 4);
    });
    await check('Контакты: автоматическое добавление после сообщения', async () => {
      await page.evaluate(() => Messenger.setUser('u4'));
      assert.equal(await page.evaluate(() => Messenger.getContacts().length), 0);
      assert.ok(await page.evaluate(() => Messenger.startDirectChat('u1')));
      assert.equal(
        await page.evaluate(() => Messenger.sendMessage('Привет из нового диалога')),
        true,
      );
      assert.equal(await page.evaluate(() => Messenger.getContacts()[0].id), 'u1');
      await page.evaluate(() => Messenger.setUser('u1'));
      assert.ok(
        await page.evaluate(() => Messenger.getContacts().some((user) => user.id === 'u4')),
      );
    });
    await check('Права: изоляция чужой беседы', async () => {
      await page.evaluate(() => Messenger.setUser('u5'));
      assert.equal(await page.evaluate(() => Messenger.openChat('c1')), false);
      assert.equal(await page.evaluate(() => Messenger.getObj('1')), null);
      assert.deepEqual(await page.evaluate(() => Messenger.getObjs()), []);
    });
    await check('Группа: создание и сообщение', async () => {
      await page.evaluate(() => Messenger.setUser('u1'));
      assert.equal(await page.evaluate(() => Messenger.createGroup('', ['u2', 'u3'])), null);
      assert.equal(
        await page.evaluate(() => Messenger.createGroup('Неверная группа', ['missing'])),
        null,
      );
      assert.ok(await page.evaluate(() => Messenger.createGroup('Команда ЛР6', ['u2', 'u3'])));
      assert.equal(await page.evaluate(() => Messenger.sendMessage('План работы команды')), true);
      assert.match(await page.locator('#chat-title').innerText(), /Команда ЛР6/);
      assert.equal(await page.locator('#messages article').count(), 1);
      await screenshot('07-group');
      await page
        .locator('main')
        .screenshot({ path: path.join(output, '07-group-detail.png'), animations: 'disabled' });
    });
    await check('Настройки и журнал звонков', async () => {
      assert.equal(
        await page.evaluate(() =>
          Messenger.updateSettings({ compact: true, notifications: false }),
        ),
        true,
      );
      assert.equal(await page.locator('body').getAttribute('class'), 'compact');
      assert.equal(await page.evaluate(() => Messenger.updateSettings({ compact: 'true' })), false);
      assert.ok(await page.evaluate(() => Messenger.recordCall('u2', 75)));
      assert.equal(await page.evaluate(() => Messenger.recordCall('u2', -1)), null);
      await page.evaluate(() => {
        location.hash = 'calls';
      });
      assert.equal(await page.locator('#calls-list li').count(), 3);
      await screenshot('08-calls');
      await page
        .locator('main')
        .screenshot({ path: path.join(output, '08-calls-detail.png'), animations: 'disabled' });
    });
    await check('Администратор: проверка роли и блокировка', async () => {
      assert.equal(await page.evaluate(() => Messenger.blockUser('u2')), false);
      await page.evaluate(() => Messenger.setUser('u6'));
      assert.equal(await page.evaluate(() => Messenger.blockUser('u2')), true);
      assert.equal(await page.evaluate(() => Messenger.setUser('u2')), false);
      assert.equal(await page.evaluate(() => Messenger.blockUser('u6')), false);
      assert.equal(
        await page.evaluate(() => Messenger.broadcast('Проверка обновления приложения')),
        true,
      );
      assert.equal(
        await page.evaluate(() => Messenger.broadcast('Акция для пользователей', 'advertisement')),
        true,
      );
      assert.equal(await page.evaluate(() => Messenger.updateVersion('1.1')), true);
      await page.evaluate(() => {
        location.hash = 'admin';
      });
      assert.match(await page.locator('#admin-content').innerText(), /Заблокирован/);
      assert.match(await page.locator('#app-version').innerText(), /1.1/);
      await screenshot('09-admin');
    });
    await check('Рассылка видна обычному пользователю', async () => {
      await page.evaluate(() => Messenger.setUser('u3'));
      assert.equal(await page.locator('#notifications').isVisible(), true);
      assert.match(await page.locator('#notifications').innerText(), /Проверка обновления/);
    });
    await check('Блокировка запрещает отправку адресату', async () => {
      await page.evaluate(() => {
        Messenger.setUser('u1');
        Messenger.openChat('c1');
      });
      assert.equal(await page.evaluate(() => Messenger.sendMessage('Проверка блокировки')), false);
    });
    await check('Регистрация: обязательные поля, дубли и пароль', async () => {
      const user = await page.evaluate(() =>
        Messenger.registerUser({
          fullName: 'Тестовый Пользователь',
          phone: '+375297770088',
          email: 'new@example.com',
          login: 'test.user',
          password: 'StrongPass22!',
        }),
      );
      assert.ok(user.id);
      assert.equal(Object.hasOwn(user, 'password'), false);
      assert.equal(await page.evaluate(() => Messenger.registerUser({ fullName: 'x' })), null);
      assert.equal(
        await page.evaluate(() =>
          Messenger.registerUser({
            fullName: 'Дубликат',
            phone: '+375297770088',
            email: 'new@example.com',
            login: 'test.user',
            password: 'StrongPass22!',
          }),
        ),
        null,
      );
      assert.equal(await page.evaluate(() => Messenger.login('test.user', 'wrong')), false);
      assert.equal(await page.evaluate(() => Messenger.login('test.user', 'StrongPass22!')), true);
      assert.match(await page.locator('#current-user').innerText(), /Тестовый Пользователь/);
    });
    await check('DOM: последняя страница корректируется после удаления', async () => {
      await reset();
      await page.evaluate(() => Messenger.showMessages({}, 0, 20));
      assert.equal(await page.evaluate(() => Messenger.sendMessage('Последняя страница')), true);
      await page.evaluate(() => Messenger.showMessages({}, 20, 20));
      const id = await page.locator('#messages article').getAttribute('data-id');
      assert.equal(await page.evaluate((messageId) => Messenger.removeObj(messageId), id), true);
      assert.equal(await page.locator('#messages article').count(), 20);
      assert.match(await page.locator('#pagination').innerText(), /Страница 1 из 1/);
    });
    await check('Мобильная вёрстка без горизонтальной прокрутки', async () => {
      await reset();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => Messenger.showMessages({}, 0, 3));
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
      await screenshot('10-mobile');
    });
    await check('Ошибки JavaScript отсутствуют', async () => assert.deepEqual(errors, []));
  } finally {
    await browser.close();
    const passed = results.filter((item) => item.passed).length;
    fs.writeFileSync(
      path.join(output, 'test-results.json'),
      JSON.stringify({ passed, total: results.length, results, errors }, null, 2),
    );
    console.log(`${passed}/${results.length} проверок пройдено.`);
    for (const result of results.filter((item) => !item.passed))
      console.error(result.test, result.error);
    if (passed !== results.length) process.exitCode = 1;
  }
})();
