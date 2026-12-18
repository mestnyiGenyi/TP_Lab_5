(function (namespace) {
  'use strict';

  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  const unique = (values) => new Set(values).size === values.length;

  // Восстановление сначала проверяется целиком; рабочая модель меняется только после успеха.
  function decodeSnapshot(snapshot) {
    if (!isRecord(snapshot) || snapshot.schemaVersion !== 1)
      throw new Error('Неизвестный формат данных.');
    const { users, chats, messages, contacts, calls, settings, credentials, notifications } =
      snapshot;
    if (
      ![users, chats, messages, calls, credentials, notifications].every(Array.isArray) ||
      !isRecord(contacts) ||
      !isRecord(settings)
    )
      throw new Error('Повреждена структура данных.');
    if (
      !users.length ||
      !users.every(
        (user) =>
          isRecord(user) &&
          /^(u\d+|user-[\da-f-]{36})$/.test(user.id) &&
          text(user.fullName) &&
          /^[a-z\d._-]{3,30}$/i.test(user.login) &&
          /^\+\d{10,15}$/.test(user.phone) &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) &&
          ['admin', 'user'].includes(user.role) &&
          typeof user.blocked === 'boolean' &&
          Object.keys(user).every((key) =>
            ['id', 'fullName', 'login', 'phone', 'email', 'role', 'blocked'].includes(key),
          ),
      )
    ) {
      throw new Error('Повреждены сведения о пользователях.');
    }
    for (const field of ['id', 'login', 'email', 'phone']) {
      if (!unique(users.map((user) => user[field].toLowerCase())))
        throw new Error('Повторяются пользователи.');
    }
    const userIds = new Set(users.map((user) => user.id));
    if (!users.some((user) => user.role === 'admin' && !user.blocked))
      throw new Error('Нет администратора.');
    if (
      !unique(chats.map((chat) => chat.id)) ||
      !chats.every(
        (chat) =>
          isRecord(chat) &&
          text(chat.id) &&
          text(chat.title) &&
          ['direct', 'group'].includes(chat.type) &&
          Array.isArray(chat.memberIds) &&
          unique(chat.memberIds) &&
          chat.memberIds.every((id) => userIds.has(id)) &&
          (chat.type === 'direct' ? chat.memberIds.length === 2 : chat.memberIds.length >= 3),
      )
    ) {
      throw new Error('Повреждены беседы.');
    }
    const revivedMessages = messages.map((message) => ({
      ...message,
      createdAt: reviveDate(message.createdAt),
    }));
    const collection = new namespace.MessageCollection(revivedMessages);
    for (const message of revivedMessages) {
      const chat = chats.find((item) => item.id === message.chatId);
      const author = users.find((user) => user.login === message.author);
      if (
        !chat ||
        !author ||
        !chat.memberIds.includes(author.id) ||
        (chat.type === 'group'
          ? message.recipientId !== null
          : !chat.memberIds.includes(message.recipientId) || message.recipientId === author.id)
      ) {
        throw new Error('Нарушены связи сообщений.');
      }
    }
    for (const [id, ids] of Object.entries(contacts)) {
      if (
        !userIds.has(id) ||
        !Array.isArray(ids) ||
        !unique(ids) ||
        ids.some((target) => target === id || !userIds.has(target))
      )
        throw new Error('Повреждены контакты.');
    }
    if (
      !unique(calls.map((call) => call.id)) ||
      !calls.every(
        (call) =>
          isRecord(call) &&
          text(call.id) &&
          userIds.has(call.callerId) &&
          userIds.has(call.recipientId) &&
          call.callerId !== call.recipientId &&
          Number.isSafeInteger(call.duration) &&
          call.duration >= 0 &&
          ['completed', 'missed', 'cancelled'].includes(call.status) &&
          (call.status === 'completed' || call.duration === 0),
      )
    )
      throw new Error('Повреждён журнал звонков.');
    for (const [id, value] of Object.entries(settings)) {
      if (
        !userIds.has(id) ||
        !isRecord(value) ||
        Object.entries(value).some(
          ([key, enabled]) =>
            !['notifications', 'compact'].includes(key) || typeof enabled !== 'boolean',
        )
      )
        throw new Error('Повреждены настройки.');
    }
    if (
      !unique(credentials.map((entry) => entry[0])) ||
      !credentials.every(
        (entry) =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          userIds.has(entry[0]) &&
          isRecord(entry[1]) &&
          text(entry[1].salt) &&
          /^[a-f\d]{64}$/.test(entry[1].hash),
      )
    )
      throw new Error('Повреждены учётные записи.');
    if (credentials.length !== users.length) throw new Error('Не хватает данных для входа.');
    if (
      !notifications.every(
        (notice) =>
          isRecord(notice) &&
          text(notice.id) &&
          text(notice.description) &&
          notice.description.length < 200 &&
          ['notification', 'advertisement'].includes(notice.type),
      )
    )
      throw new Error('Повреждены рассылки.');
    if (!/^\d+\.\d+(\.\d+)?$/.test(snapshot.version)) throw new Error('Повреждена версия.');
    if (snapshot.sessionUserId !== null && !userIds.has(snapshot.sessionUserId))
      throw new Error('Повреждён сеанс.');
    if (
      snapshot.activeChatId !== null &&
      !chats.some(
        (chat) =>
          chat.id === snapshot.activeChatId && chat.memberIds.includes(snapshot.sessionUserId),
      )
    )
      throw new Error('Повреждён выбранный чат.');
    return {
      ...snapshot,
      collection,
      calls: calls.map((call) => ({ ...call, createdAt: reviveDate(call.createdAt) })),
      notifications: notifications.map((notice) => ({
        ...notice,
        createdAt: reviveDate(notice.createdAt),
      })),
    };
  }

  function reviveDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value))
      throw new Error('Некорректная дата.');
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error('Некорректная дата.');
    return date;
  }

  namespace.decodeSnapshot = decodeSnapshot;
})(window.MessengerLab);
