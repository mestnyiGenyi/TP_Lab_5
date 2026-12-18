(function (namespace) {
  'use strict';

  const model = new namespace.MessengerModel(namespace.createSeedData());
  const view = new namespace.MessengerView(document);
  const config = window.MessengerConfig;
  const restored = model.restore(); // Единственное чтение сохранения на старте.
  let userId = model.sessionUserId;
  let chatId = model.activeChatId || config.chatId;
  let skip = 0;
  let top = config.pageSize;
  let filter = {};

  const currentUser = () => {
    const user = model.getUser(userId);
    return user && !user.blocked ? user : null;
  };
  const currentChat = () => {
    const chat = model.getChat(chatId);
    if (!currentUser() || !chat?.memberIds.includes(userId)) return null;
    if (chat.type === 'direct') {
      chat.title = model.getUser(chat.memberIds.find((id) => id !== userId)).fullName;
    }
    return chat;
  };
  const isAdmin = () => currentUser()?.role === 'admin';
  const allowedMessage = (message) => {
    const user = currentUser();
    const chat = message && model.getChat(message.chatId);
    if (!user || !chat || !chat.memberIds.includes(user.id) || message.author !== user.login)
      return false;
    if (chat.type === 'group') return message.recipientId === null;
    const recipient = model.getUser(message.recipientId);
    return (
      recipient &&
      !recipient.blocked &&
      recipient.id !== user.id &&
      chat.memberIds.includes(recipient.id)
    );
  };

  function render() {
    const user = currentUser();
    const chat = currentChat();
    const query = { ...filter, chatId: { eq: chat?.id || '__none__' } };
    const matching = user && chat ? model.messages.getObjs(0, model.messages.size, query) : [];
    // После удаления последнего элемента страницы показываем предыдущую страницу.
    skip = Math.min(skip, Math.max(0, (Math.ceil(matching.length / top) - 1) * top));
    const chats = user
      ? model.chats
          .filter((item) => item.memberIds.includes(user.id))
          .map((item) => {
            if (item.type === 'direct') {
              item.title = model.getUser(item.memberIds.find((id) => id !== user.id)).fullName;
            }
            return item;
          })
      : [];
    view.render({
      user,
      chat,
      messages: matching.slice(skip, skip + top),
      total: matching.length,
      skip,
      top,
      filter,
      users: model.users,
      chats,
      contacts: user ? model.getContacts(user.id) : [],
      calls: user
        ? model.calls.filter((call) => call.callerId === user.id || call.recipientId === user.id)
        : [],
      settings: user ? model.getSettings(user.id) : {},
      notifications: model.notifications,
      version: model.version,
      storageError: model.storageError,
      messageCount: user
        ? model.messages
            .getObjs(0, model.messages.size)
            .filter((message) => chats.some((item) => item.id === message.chatId)).length
        : 0,
    });
  }

  function persist() {
    model.setSession(userId, currentChat()?.id || null);
    return model.save();
  }

  function finish(result, text) {
    if (result) persist();
    render();
    view.showNotice(
      result ? text : 'Действие отклонено: проверьте данные и права пользователя.',
      Boolean(result),
    );
    return result;
  }

  const api = {
    getObj(id) {
      const message = model.messages.getObj(id);
      return message && currentUser() && model.getChat(message.chatId)?.memberIds.includes(userId)
        ? message
        : null;
    },
    getObjs(pageSkip = 0, pageTop = 10, filters = {}) {
      if (!currentUser()) return [];
      const visible = model.messages
        .getObjs(0, model.messages.size)
        .filter((message) => model.getChat(message.chatId)?.memberIds.includes(userId));
      return new namespace.MessageCollection(visible).getObjs(pageSkip, pageTop, filters);
    },
    validateObj(object) {
      return model.messages.validateObj(object);
    },
    addObj(object) {
      const added = allowedMessage(object) && model.messages.addObj(object);
      if (added) model.ensureCorrespondents(object);
      return finish(Boolean(added), 'Сообщение добавлено');
    },
    sendMessage(description, attachments = [], photoLink) {
      const user = currentUser();
      const chat = currentChat();
      if (!user || !chat) return finish(false);
      const message = {
        id: `m-${crypto.randomUUID()}`,
        description,
        createdAt: new Date(),
        author: user.login,
        chatId: chat.id,
        recipientId: chat.type === 'direct' ? chat.memberIds.find((id) => id !== user.id) : null,
        attachments,
      };
      if (photoLink !== undefined) message.photoLink = photoLink;
      return api.addObj(message);
    },
    editObj(id, patch) {
      const message = api.getObj(id);
      const allowed = message && message.author === currentUser()?.login;
      // Сообщение нельзя перенести в другую беседу или адресовать другому человеку.
      if (patch && (Object.hasOwn(patch, 'chatId') || Object.hasOwn(patch, 'recipientId')))
        return finish(false);
      return finish(Boolean(allowed && model.messages.editObj(id, patch)), 'Сообщение изменено');
    },
    removeObj(id) {
      const message = api.getObj(id);
      return finish(
        Boolean(message && message.author === currentUser()?.login && model.messages.removeObj(id)),
        'Сообщение удалено',
      );
    },
    addAll(objects) {
      if (!Array.isArray(objects)) throw new TypeError('Ожидается массив сообщений.');
      const rejected = objects.filter((object) => !api.addObj(object));
      return rejected;
    },
    showMessages(filters = {}, pageSkip = 0, pageTop = config.pageSize) {
      if (!Number.isSafeInteger(pageTop) || pageTop < 1)
        throw new TypeError('Размер страницы должен быть положительным целым числом.');
      model.messages.getObjs(pageSkip, pageTop, filters);
      filter = structuredClone(filters);
      skip = pageSkip;
      top = pageTop;
      render();
      return api.getObjs(skip, top, { ...filter, chatId: { eq: chatId } });
    },
    openChat(id) {
      const chat = model.getChat(id);
      if (!currentUser() || !chat?.memberIds.includes(userId)) return false;
      chatId = id;
      skip = 0;
      filter = {};
      persist();
      render();
      location.hash = 'chat';
      return true;
    },
    setUser(id) {
      if (id !== null && (!model.getUser(id) || model.getUser(id).blocked)) return false;
      userId = id;
      chatId = model.chats.find((chat) => chat.memberIds.includes(id))?.id || null;
      skip = 0;
      filter = {};
      persist();
      render();
      return true;
    },
    logout() {
      return api.setUser(null);
    },
    async registerUser(data) {
      const user = await model.registerUser(data);
      return finish(user, 'Пользователь зарегистрирован');
    },
    async login(login, password) {
      const user = await model.authenticate(login, password);
      return user ? api.setUser(user.id) : finish(false);
    },
    addContact(query) {
      return finish(
        Boolean(currentUser() && model.addContact(userId, query)),
        'Собеседник добавлен',
      );
    },
    getContacts() {
      return currentUser() ? model.getContacts(userId) : [];
    },
    startDirectChat(targetId) {
      const id = currentUser() && model.createDirectChat(userId, targetId);
      return id ? api.openChat(id) && id : null;
    },
    createGroup(title, memberIds) {
      const id = currentUser() && model.createGroup(userId, title, memberIds);
      if (id) api.openChat(id);
      return id || null;
    },
    updateSettings(patch) {
      return finish(
        Boolean(currentUser() && model.updateSettings(userId, patch)),
        'Настройки сохранены',
      );
    },
    recordCall(targetId, duration = 0, status = 'completed') {
      return finish(
        currentUser() && model.recordCall(userId, targetId, duration, status),
        'Запись о звонке добавлена',
      );
    },
    blockUser(id, blocked = true) {
      return finish(
        Boolean(isAdmin() && model.blockUser(id, blocked)),
        'Статус пользователя изменён',
      );
    },
    broadcast(description, type = 'notification') {
      return finish(Boolean(isAdmin() && model.broadcast(description, type)), 'Рассылка добавлена');
    },
    updateVersion(version) {
      return finish(
        Boolean(isAdmin() && model.updateVersion(version)),
        'Версия приложения обновлена',
      );
    },
    loadMore() {
      top += config.pageSize;
      render();
    },
    showLatest() {
      const count = api.getObjs(0, model.messages.size, { chatId: { eq: chatId } }).length;
      return api.showMessages(
        { sortBy: 'createdAt', order: 'asc' },
        Math.max(0, Math.floor((count - 1) / config.pageSize) * config.pageSize),
      );
    },
    findUser(query) {
      return currentUser()
        ? model.users.find((user) => user.login === query || user.phone === query) || null
        : null;
    },
    save() {
      const saved = persist();
      render();
      return saved;
    },
    getState() {
      const user = currentUser();
      return {
        user,
        chat: currentChat(),
        users: user ? model.users : [],
        chats: user ? model.chats.filter((chat) => chat.memberIds.includes(userId)) : [],
        calls: user
          ? model.calls.filter((call) => call.callerId === userId || call.recipientId === userId)
          : [],
        settings: user ? model.getSettings(userId) : {},
        version: model.version,
        storageError: model.storageError,
      };
    },
  };

  api.ready = (async () => {
    try {
      await model.initializeDemoAccounts();
      if (!restored) persist();
      render();
      new namespace.MessengerController(document, api, view).bind();
      if (!location.hash) location.hash = currentUser() ? 'home' : 'login';
    } catch (error) {
      view.showNotice(
        'Не удалось запустить приложение. Откройте его через localhost в современном браузере.',
        false,
      );
      console.error(error);
    } finally {
      document.getElementById('startup-status').hidden = true;
      document.body.dataset.ready = 'true';
    }
  })();
  // API ЛР6 сохранён для демонстрации; пользовательские действия обрабатывает Controller.
  window.Messenger = Object.freeze(api);
})(window.MessengerLab);
