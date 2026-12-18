(function (namespace) {
  'use strict';

  class MessengerModel {
    constructor(seed) {
      this.messages = new namespace.MessageCollection(seed.messages);
      this._users = structuredClone(seed.users);
      this._chats = structuredClone(seed.chats);
      this._contacts = structuredClone(seed.contacts);
      this._calls = structuredClone(seed.calls);
      this._credentials = new Map();
      this._settings = {};
      this._notifications = [];
      this._version = '1.0';
      this._sessionUserId = null;
      this._activeChatId = null;
      this._restoreAttempted = false;
      this._storageLocked = false;
      this._storageError = '';
      this._saved = false;
    }

    get sessionUserId() {
      return this._sessionUserId;
    }
    get activeChatId() {
      return this._activeChatId;
    }
    get storageError() {
      return this._storageError;
    }
    get saved() {
      return this._saved;
    }

    restore(storage) {
      if (this._restoreAttempted) return false;
      this._restoreAttempted = true;
      try {
        const source = (storage || window.localStorage).getItem(window.MessengerConfig.storageKey);
        if (source === null) return false;
        const state = namespace.decodeSnapshot(JSON.parse(source));
        this.messages = state.collection;
        this._users = state.users;
        this._chats = state.chats;
        this._contacts = state.contacts;
        this._calls = state.calls;
        this._settings = state.settings;
        this._credentials = new Map(state.credentials);
        this._notifications = state.notifications;
        this._version = state.version;
        this._sessionUserId = state.sessionUserId;
        this._activeChatId = state.activeChatId;
        this._saved = true;
        return true;
      } catch {
        this._storageLocked = true;
        this._storageError =
          'Не удалось прочитать сохранённые данные. Показаны начальные данные; исходное сохранение оставлено без изменений.';
        return false;
      }
    }

    save(storage) {
      if (this._storageLocked) return false;
      try {
        const snapshot = {
          schemaVersion: 1,
          messages: this.messages.getObjs(0, this.messages.size),
          users: this._users,
          chats: this._chats,
          contacts: this._contacts,
          calls: this._calls,
          settings: this._settings,
          credentials: [...this._credentials],
          notifications: this._notifications,
          version: this._version,
          sessionUserId: this._sessionUserId,
          activeChatId: this._activeChatId,
        };
        (storage || window.localStorage).setItem(
          window.MessengerConfig.storageKey,
          JSON.stringify(snapshot),
        );
        this._saved = true;
        this._storageError = '';
        return true;
      } catch {
        this._saved = false;
        this._storageError =
          'Изменения применены, но браузер не смог их сохранить. Освободите место или разрешите хранение данных.';
        return false;
      }
    }

    async initializeDemoAccounts() {
      for (const user of this._users) {
        if (!this._credentials.has(user.id)) {
          this._credentials.set(user.id, await this._hashPassword('Lab7Demo22!'));
        }
      }
    }

    setSession(userId, chatId = null) {
      this._sessionUserId = userId;
      this._activeChatId = chatId;
    }

    get users() {
      return structuredClone(this._users);
    }
    get chats() {
      return structuredClone(this._chats);
    }
    get calls() {
      return structuredClone(this._calls);
    }
    get notifications() {
      return structuredClone(this._notifications);
    }
    get version() {
      return this._version;
    }

    getUser(id) {
      return this.users.find((user) => user.id === id) || null;
    }

    getChat(id) {
      return this.chats.find((chat) => chat.id === id) || null;
    }

    getContacts(userId) {
      return this.users.filter((user) => (this._contacts[userId] || []).includes(user.id));
    }

    addContact(userId, query) {
      if (typeof query !== 'string') return false;
      const target = this._users.find((user) => user.login === query || user.phone === query);
      if (!this.getUser(userId) || !target || target.id === userId || target.blocked) return false;
      this._contacts[userId] ||= [];
      if (this._contacts[userId].includes(target.id)) return false;
      this._contacts[userId].push(target.id);
      return true;
    }

    createDirectChat(userId, targetId) {
      const members = [this.getUser(userId), this.getUser(targetId)];
      if (userId === targetId || members.some((user) => !user || user.blocked)) return null;
      const existing = this._chats.find(
        (chat) =>
          chat.type === 'direct' &&
          chat.memberIds.includes(userId) &&
          chat.memberIds.includes(targetId),
      );
      if (existing) return existing.id;
      const id = this._id('chat');
      this._chats.push({
        id,
        title: members[1].fullName,
        type: 'direct',
        memberIds: [userId, targetId],
      });
      return id;
    }

    createGroup(userId, title, memberIds) {
      if (
        typeof title !== 'string' ||
        !title.trim() ||
        title.length > 80 ||
        !Array.isArray(memberIds)
      )
        return null;
      const ids = [...new Set([userId, ...memberIds])];
      if (ids.length < 3 || ids.some((id) => !this.getUser(id) || this.getUser(id).blocked))
        return null;
      const id = this._id('group');
      this._chats.push({ id, title: title.trim(), type: 'group', memberIds: ids });
      return id;
    }

    ensureCorrespondents(message) {
      const chat = this.getChat(message.chatId);
      if (chat.type !== 'direct') return;
      const author = this._users.find((user) => user.login === message.author);
      const recipient = this.getUser(message.recipientId);
      for (const [owner, contact] of [
        [author, recipient],
        [recipient, author],
      ]) {
        this._contacts[owner.id] ||= [];
        if (!this._contacts[owner.id].includes(contact.id))
          this._contacts[owner.id].push(contact.id);
      }
    }

    getSettings(userId) {
      return { notifications: true, compact: false, ...(this._settings[userId] || {}) };
    }

    updateSettings(userId, patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
      const keys = Object.keys(patch);
      if (
        !keys.length ||
        keys.some(
          (key) => !['notifications', 'compact'].includes(key) || typeof patch[key] !== 'boolean',
        )
      )
        return false;
      this._settings[userId] = { ...this.getSettings(userId), ...patch };
      return true;
    }

    recordCall(callerId, recipientId, duration = 0, status = 'completed') {
      const target = this.getUser(recipientId);
      if (!target || target.blocked || callerId === recipientId) return null;
      if (
        !Number.isSafeInteger(duration) ||
        duration < 0 ||
        !['completed', 'missed', 'cancelled'].includes(status)
      )
        return null;
      if (status !== 'completed' && duration !== 0) return null;
      const call = {
        id: this._id('call'),
        callerId,
        recipientId,
        duration,
        status,
        createdAt: new Date(),
      };
      this._calls.push(call);
      return structuredClone(call);
    }

    blockUser(id, blocked) {
      const user = this._users.find((item) => item.id === id);
      if (!user || user.role === 'admin' || typeof blocked !== 'boolean') return false;
      user.blocked = blocked;
      return true;
    }

    broadcast(description, type = 'notification') {
      if (typeof description !== 'string' || !description.trim() || description.length >= 200)
        return false;
      if (!['notification', 'advertisement'].includes(type)) return false;
      this._notifications.push({
        id: this._id('notice'),
        description,
        type,
        createdAt: new Date(),
      });
      return true;
    }

    updateVersion(version) {
      if (typeof version !== 'string' || !/^\d+\.\d+(\.\d+)?$/.test(version)) return false;
      this._version = version;
      return true;
    }

    async registerUser(data) {
      if (!data || typeof data !== 'object') return null;
      const { fullName, phone, email, login, password } = data;
      if (![fullName, phone, email, login, password].every((value) => typeof value === 'string'))
        return null;
      if (!fullName.trim() || fullName.length > 100 || !/^\+\d{10,15}$/.test(phone)) return null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-zA-Z0-9._-]{3,30}$/.test(login))
        return null;
      if (password.length < 8 || password.length > 128) return null;
      const credential = await this._hashPassword(password);
      // Повторная проверка после await исключает дубликаты при одновременной регистрации.
      if (
        this._users.some(
          (user) =>
            user.login.toLowerCase() === login.toLowerCase() ||
            user.email.toLowerCase() === email.toLowerCase() ||
            user.phone === phone,
        )
      )
        return null;
      const user = {
        id: this._id('user'),
        fullName: fullName.trim(),
        phone,
        email,
        login,
        role: 'user',
        blocked: false,
      };
      this._users.push(user);
      this._contacts[user.id] = [];
      this._credentials.set(user.id, credential);
      return structuredClone(user);
    }

    async authenticate(login, password) {
      const user = this._users.find((item) => item.login === login && !item.blocked);
      const credential = user && this._credentials.get(user.id);
      if (!credential || typeof password !== 'string') return null;
      const candidate = await this._hashPassword(password, credential.salt);
      return candidate.hash === credential.hash ? this.getUser(user.id) : null;
    }

    async _hashPassword(password, salt = crypto.randomUUID()) {
      const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits'],
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: new TextEncoder().encode(salt),
          iterations: 100000,
          hash: 'SHA-256',
        },
        key,
        256,
      );
      const hash = Array.from(new Uint8Array(bits), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      return { salt, hash };
    }

    _id(prefix) {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  }

  namespace.MessengerModel = MessengerModel;
})(window.MessengerLab);
