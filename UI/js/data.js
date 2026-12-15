(function (namespace) {
  'use strict';

  const users = [
    {
      id: 'u1',
      fullName: 'Данила Булынко',
      login: 'danila.b',
      phone: '+375291110022',
      email: 'danila@example.com',
      role: 'user',
      blocked: false,
    },
    {
      id: 'u2',
      fullName: 'Анна Ковалёва',
      login: 'anna.k',
      phone: '+375292220033',
      email: 'anna@example.com',
      role: 'user',
      blocked: false,
    },
    {
      id: 'u3',
      fullName: 'Марк Иванов',
      login: 'mark.i',
      phone: '+375293330044',
      email: 'mark@example.com',
      role: 'user',
      blocked: false,
    },
    {
      id: 'u4',
      fullName: 'Ольга Соколова',
      login: 'olga.s',
      phone: '+375294440055',
      email: 'olga@example.com',
      role: 'user',
      blocked: false,
    },
    {
      id: 'u5',
      fullName: 'Денис Орлов',
      login: 'denis.o',
      phone: '+375295550066',
      email: 'denis@example.com',
      role: 'user',
      blocked: false,
    },
    {
      id: 'u6',
      fullName: 'Администратор',
      login: 'admin',
      phone: '+375296660077',
      email: 'admin@example.com',
      role: 'admin',
      blocked: false,
    },
  ];

  const chats = [
    { id: 'c1', title: 'Анна Ковалёва', type: 'direct', memberIds: ['u1', 'u2'] },
    { id: 'c2', title: 'Учебный проект', type: 'group', memberIds: ['u1', 'u2', 'u3'] },
  ];

  const texts = [
    'Привет! Посмотрела макет приложения.',
    'Привет! Сегодня добавляю работу с JavaScript.',
    'Давай начнём с коллекции сообщений.',
    'Подготовил модель и проверку обязательных полей.',
    'Проверь, что идентификаторы уникальны.',
    'Да, повторяющиеся id теперь отклоняются.',
    'Нужно добавить фильтр по автору.',
    'Сделаю фильтрацию по всем полям сообщения.',
    'Ещё пригодится поиск по тексту.',
    'Поиск по описанию уже готов.',
    'Как работает переход между страницами?',
    'Параметры skip и top управляют пагинацией.',
    'Можно отсортировать сообщения по дате?',
    'Да, поддерживаются оба направления сортировки.',
    'Прикрепляю список задач для обсуждения.',
    'Файл получил. Проверю пункты вечером.',
    'Редактировать можно только свои сообщения.',
    'Права проверяются перед изменением модели.',
    'Не забудь проверить гостевой режим.',
    'Гость видит приглашение войти в приложение.',
    'Давай обсудим проект в общем чате.',
    'Создал групповой чат для нашей команды.',
    'Я проверю список звонков и настройки.',
    'Хорошо! После тестирования подготовлю отчёт.',
  ];

  const messages = texts.map((description, index) => ({
    id: String(index + 1),
    description,
    createdAt: new Date(Date.UTC(2026, 11, 14, 14, index * 2)),
    author: index % 2 === 0 ? 'anna.k' : 'danila.b',
    chatId: index < 20 ? 'c1' : 'c2',
    recipientId: index < 20 ? (index % 2 === 0 ? 'u1' : 'u2') : null,
    attachments: index === 14 ? [{ name: 'Задачи.txt', size: 128, type: 'text/plain' }] : [],
  }));

  // Отдельная фабрика возвращает независимые Date и массивы для каждого запуска.
  namespace.createSeedData = () =>
    structuredClone({
      users,
      chats,
      messages,
      contacts: { u1: ['u2', 'u3', 'u4'], u2: ['u1'], u3: ['u1'], u4: [], u5: [], u6: [] },
      calls: [
        {
          id: 'call1',
          callerId: 'u1',
          recipientId: 'u2',
          createdAt: new Date('2026-12-14T13:00:00Z'),
          duration: 182,
          status: 'completed',
        },
        {
          id: 'call2',
          callerId: 'u3',
          recipientId: 'u1',
          createdAt: new Date('2026-12-14T12:30:00Z'),
          duration: 0,
          status: 'missed',
        },
      ],
    });
})((window.MessengerLab = window.MessengerLab || {}));
