(function (namespace) {
  'use strict';

  function runCollectionTests() {
    const results = [];
    function check(name, test) {
      try {
        if (!test()) throw new Error('Проверка вернула false');
        results.push({ test: name, passed: true });
      } catch (error) {
        results.push({ test: name, passed: false, error: error.message });
      }
    }
    function throws(callback) {
      try {
        callback();
        return false;
      } catch (error) {
        return error instanceof TypeError;
      }
    }
    const seed = namespace.createSeedData().messages;
    const collection = new namespace.MessageCollection(seed);
    const sample = { ...seed[0], id: '100' };

    check('Начальная коллекция содержит 24 сообщения', () => collection.size === 24);
    check(
      'Сортировка id по умолчанию и top=10',
      () =>
        collection
          .getObjs()
          .map((item) => item.id)
          .join() === '1,2,3,4,5,6,7,8,9,10',
    );
    check('Пагинация skip=10, top=10', () => collection.getObjs(10, 10)[0].id === '11');
    check(
      'top=0 и страница за пределами массива',
      () => collection.getObjs(0, 0).length === 0 && collection.getObjs(100, 10).length === 0,
    );
    check(
      'Некорректная пагинация отклоняется',
      () => throws(() => collection.getObjs(-1)) && throws(() => collection.getObjs(0, 1.5)),
    );
    check('Фильтр по автору', () => collection.getObjs(0, 24, { author: 'anna.k' }).length === 12);
    check(
      'Поиск по тексту без учёта регистра',
      () => collection.getObjs(0, 24, { description: 'ПРИВЕТ' }).length === 2,
    );
    check('Фильтры по всем полям', () =>
      ['id', 'description', 'createdAt', 'author', 'chatId', 'recipientId', 'attachments'].every(
        (field) =>
          collection
            .getObjs(0, 24, { [field]: { eq: seed[0][field] } })
            .some((item) => item.id === '1'),
      ),
    );
    check('Сортировки по всем полям в обоих направлениях', () =>
      [
        'id',
        'description',
        'createdAt',
        'author',
        'photoLink',
        'chatId',
        'recipientId',
        'attachments',
      ].every((sortBy) =>
        ['asc', 'desc'].every(
          (order) => collection.getObjs(0, 24, { sortBy, order }).length === 24,
        ),
      ),
    );
    check(
      'Сортировка по дате убывания',
      () => collection.getObjs(0, 1, { sortBy: 'createdAt', order: 'desc' })[0].id === '24',
    );
    check(
      'Интервал дат',
      () =>
        collection.getObjs(0, 24, { createdAt: { from: seed[0].createdAt, to: seed[1].createdAt } })
          .length === 2,
    );
    check(
      'Некорректный фильтр отклоняется',
      () =>
        throws(() => collection.getObjs(0, 10, { unknown: 1 })) &&
        throws(() => collection.getObjs(0, 10, { sortBy: 'missing' })) &&
        throws(() => collection.getObjs(0, 10, { createdAt: '2026-12-14' })),
    );
    check(
      'getObj для существующего и неизвестного id',
      () =>
        collection.getObj('1').id === '1' &&
        collection.getObj('missing') === null &&
        collection.getObj(null) === null,
    );
    check('Защитное копирование Date, вложений и массива', () => {
      const object = collection.getObj('15');
      object.createdAt.setFullYear(2000);
      object.attachments[0].name = 'Изменено';
      const list = collection.getObjs();
      list[0].description = 'Изменено';
      return (
        collection.getObj('15').createdAt.getFullYear() === 2026 &&
        collection.getObj('15').attachments[0].name === 'Задачи.txt' &&
        collection.getObj('1').description !== 'Изменено'
      );
    });
    check('Валидное сообщение принимается', () => collection.validateObj(sample));
    check('Все обязательные поля проверяются', () =>
      ['id', 'description', 'createdAt', 'author', 'chatId', 'recipientId', 'attachments'].every(
        (field) => {
          const object = { ...sample };
          delete object[field];
          return !collection.validateObj(object);
        },
      ),
    );
    check(
      'Пустые поля и неверные типы отклоняются',
      () =>
        ['', ' ', null, 2].every((author) => !collection.validateObj({ ...sample, author })) &&
        !collection.validateObj({ ...sample, createdAt: new Date('bad') }),
    );
    check(
      'Граница длины 199 и 200',
      () =>
        collection.validateObj({ ...sample, description: 'a'.repeat(199) }) &&
        !collection.validateObj({ ...sample, description: 'a'.repeat(200) }),
    );
    check(
      'URL и вложения проверяются',
      () =>
        !collection.validateObj({ ...sample, photoLink: 'javascript:alert(1)' }) &&
        !collection.validateObj({
          ...sample,
          attachments: [{ name: 'x', size: -1, type: 'text/plain' }],
        }),
    );
    check(
      'Добавление и отклонение повторного id',
      () => collection.addObj(sample) && !collection.addObj(sample),
    );
    check(
      'Фильтр по необязательному photoLink',
      () =>
        collection.editObj('100', { photoLink: 'https://example.com/photo.png' }) &&
        collection.getObjs(0, 30, { photoLink: { contains: 'photo.png' } }).length === 1,
    );
    check(
      'Редактирование и сохранение остальных полей',
      () =>
        collection.editObj('100', { description: 'Новый текст' }) &&
        collection.getObj('100').author === sample.author,
    );
    check('id, author, createdAt неизменяемы', () =>
      ['id', 'author', 'createdAt'].every(
        (field) => !collection.editObj('100', { [field]: sample[field] }),
      ),
    );
    check(
      'Невалидная правка атомарна',
      () =>
        !collection.editObj('100', { description: '' }) &&
        collection.getObj('100').description === 'Новый текст',
    );
    check(
      'Неизвестный id и пустая правка отклоняются',
      () =>
        !collection.editObj('missing', { description: 'x' }) &&
        !collection.editObj('100', {}) &&
        !collection.editObj('100', { unknown: true }),
    );
    check(
      'Удаление и повторное удаление',
      () => collection.removeObj('100') && !collection.removeObj('100'),
    );
    check(
      'addAll возвращает отклонённые объекты',
      () => collection.addAll([sample, sample, {}]).length === 2 && collection.size === 25,
    );
    check(
      'Некорректный массив отклоняется',
      () =>
        throws(() => collection.addAll(null)) &&
        throws(() => new namespace.MessageCollection([{}])),
    );
    check('clear очищает коллекцию', () => {
      collection.clear();
      return collection.size === 0;
    });
    console.table(results);
    console.info(
      `Коллекция: ${results.filter((result) => result.passed).length}/${results.length} проверок пройдено.`,
    );
    return results;
  }

  window.MessengerDemo = Object.freeze({ runCollectionTests });
  console.info(
    'ЛР6, вариант 22. API: Messenger. Проверки: MessengerDemo.runCollectionTests(). Справка и сценарии: README.md.',
  );
})(window.MessengerLab);
