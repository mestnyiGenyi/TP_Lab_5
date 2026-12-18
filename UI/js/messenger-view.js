(function (namespace) {
  'use strict';

  const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

  class MessengerView {
    constructor(document) {
      this._document = document;
    }

    render(state) {
      this._element('notice').hidden = true;
      const {
        user,
        chat,
        messages,
        total,
        skip,
        top,
        filter,
        users,
        contacts,
        chats,
        calls,
        settings,
        notifications,
        version,
      } = state;
      this._set('current-user', this._node('span', user ? user.fullName : 'Гость'));
      this._element('admin-link').hidden = user?.role !== 'admin';
      this._element('logout').hidden = !user;
      for (const element of this._document.querySelectorAll('[data-auth]')) element.hidden = !user;
      for (const element of this._document.querySelectorAll('[data-admin]'))
        element.hidden = user?.role !== 'admin';
      this._element('storage-warning').hidden = !state.storageError;
      this._element('storage-warning').textContent = state.storageError;
      this._element('persistence-status').textContent = state.storageError
        ? 'Не сохранено'
        : 'Сохранено в браузере';
      this._element('chat-title').textContent = chat ? chat.title : 'Выберите беседу';
      this._element('chat-details').textContent = chat
        ? chat.type === 'group'
          ? 'Групповой чат'
          : 'Личная переписка'
        : '';
      this._element('composer').hidden = !user || !chat;
      this._element('guest-message').hidden = Boolean(user);
      this._element('messages').hidden = !user;
      this._element('message-filters').hidden = !user;
      this._element('pagination').hidden = !user;
      this._element('filter-description').value =
        typeof filter.description === 'string'
          ? filter.description
          : filter.description?.contains || filter.description?.eq || '';
      const allAuthors = this._node('option', 'Все авторы');
      allAuthors.value = '';
      this._set(
        'filter-author',
        allAuthors,
        ...users.map((person) => {
          const option = this._node('option', person.fullName);
          option.value = person.login;
          option.selected =
            (typeof filter.author === 'string' ? filter.author : filter.author?.eq) ===
            person.login;
          return option;
        }),
      );
      const filterForm = this._element('message-filters');
      filterForm.elements.sortBy.value = filter.sortBy || 'id';
      filterForm.elements.order.value = filter.order || 'asc';
      const localDate = (date) =>
        date
          ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
          : '';
      filterForm.elements.dateFrom.value = localDate(filter.createdAt?.from);
      filterForm.elements.dateTo.value = localDate(filter.createdAt?.to);
      this._element('message-summary').textContent = user
        ? `Показано ${messages.length ? skip + 1 : 0}–${skip + messages.length} из ${total} сообщений`
        : '';
      this._set(
        'messages',
        ...(messages.length
          ? messages.map((message) => this._message(message, user, users))
          : [this._node('p', 'Сообщений по этим условиям нет.', 'empty muted')]),
      );
      const more = this._button('Показать ещё 10', 'load-more');
      more.hidden = skip + messages.length >= total;
      const first = this._button('Сначала', 'first-page');
      first.hidden = skip === 0 && top === 10;
      this._set(
        'pagination',
        this._node('span', `Показано ${messages.length} из ${total}`, 'muted'),
        first,
        more,
      );
      this._set(
        'chat-list',
        ...chats.map((item) => {
          const link = this._node(
            'a',
            item.title,
            `chat-item${item.id === chat?.id ? ' active' : ''}`,
          );
          link.href = '#chat';
          link.dataset.chatId = item.id;
          return link;
        }),
      );
      this._set(
        'overview',
        ...[
          ['Сообщения', String(state.messageCount), '#chat'],
          ['Собеседники', String(contacts.length), '#contacts'],
          ['Звонки', String(calls.length), '#calls'],
        ].map(([label, count, href]) => {
          const link = this._node('a', '', 'quick-card');
          link.href = href;
          link.append(this._node('h3', label), this._node('strong', count, 'stat-value'));
          return link;
        }),
      );
      this._set(
        'contacts-list',
        ...(contacts.length
          ? contacts.map((person) => this._person(person, 'contact'))
          : [this._node('p', 'Список собеседников пуст.', 'muted')]),
      );
      this._set(
        'calls-list',
        ...(calls.length
          ? calls.map((call) => {
              const incoming = call.recipientId === user.id;
              const person = users.find(
                (item) => item.id === (incoming ? call.callerId : call.recipientId),
              );
              const item = this._node('li');
              const details = this._node('div');
              const status = { completed: 'Завершён', missed: 'Пропущен', cancelled: 'Отменён' }[
                call.status
              ];
              details.append(
                this._node('strong', person.fullName),
                this._node(
                  'p',
                  `${incoming ? 'Входящий' : 'Исходящий'} · ${person.phone} · ${dateFormat.format(call.createdAt)}`,
                ),
              );
              item.append(
                details,
                this._node('span', `${status} · ${call.duration} сек.`, 'status'),
              );
              return item;
            })
          : [this._node('li', 'Звонков пока нет.', 'muted')]),
      );
      this._set(
        'groups-list',
        ...chats
          .filter((item) => item.type === 'group')
          .map((item) => {
            const link = this._node(
              'a',
              `${item.title} · участников: ${item.memberIds.length}`,
              'person',
            );
            link.href = '#chat';
            link.dataset.chatId = item.id;
            return link;
          }),
      );
      if (!chats.some((item) => item.type === 'group'))
        this._set('groups-list', this._node('p', 'Групповых чатов пока нет.', 'muted'));
      this._element('settings-content').textContent = user
        ? 'Выберите удобный вид приложения.'
        : 'Войдите для изменения настроек.';
      const settingsForm = this._document.querySelector('[data-form="settings"]');
      settingsForm.elements.notifications.checked = Boolean(user && settings.notifications);
      settingsForm.elements.compact.checked = Boolean(user && settings.compact);
      const recipients = contacts.filter((person) => !person.blocked);
      this._set(
        'call-recipient',
        ...recipients.map((person) => {
          const option = this._node('option', `${person.fullName} · ${person.phone}`);
          option.value = person.id;
          return option;
        }),
      );
      if (!recipients.length) {
        const option = this._node('option', 'Сначала добавьте собеседника');
        option.value = '';
        this._set('call-recipient', option);
      }
      this._set(
        'group-members',
        ...users
          .filter((person) => person.id !== user?.id && !person.blocked)
          .map((person) => {
            const label = this._node('label', '', 'check');
            const checkbox = this._node('input');
            checkbox.type = 'checkbox';
            checkbox.name = 'memberIds';
            checkbox.value = person.id;
            label.append(checkbox, this._node('span', person.fullName));
            return label;
          }),
      );
      this._document.body.classList.toggle('compact', Boolean(user && settings.compact));
      this._element('notifications').hidden =
        !user || !settings.notifications || notifications.length === 0;
      this._set(
        'notifications',
        ...notifications.map((notice) => this._node('p', notice.description)),
      );
      this._renderAdmin(user, users, notifications);
      this._renderAccount(user);
      this._element('app-version').textContent = `Версия ${version}`;
    }

    showNotice(text, success = true) {
      const notice = this._element('notice');
      notice.hidden = false;
      notice.classList.toggle('notice-error', !success);
      notice.textContent = text;
    }

    _message(message, user, users) {
      const own = message.author === user?.login;
      const article = this._node('article', '', `message ${own ? 'outgoing' : 'incoming'}`);
      article.dataset.id = message.id;
      const author = users.find((person) => person.login === message.author);
      article.append(
        this._node('p', author?.fullName || message.author, 'message-author'),
        this._node('p', message.description, 'message-text'),
      );
      for (const file of message.attachments) {
        article.append(this._attachment(file));
      }
      if (message.photoLink) {
        const link = this._node('a', 'Ссылка на фотографию');
        link.href = message.photoLink;
        link.rel = 'noopener noreferrer';
        article.append(link);
      }
      const bottom = this._node('div', '', 'message-bottom');
      const time = this._node('time', dateFormat.format(message.createdAt));
      time.dateTime = message.createdAt.toISOString();
      bottom.append(time, this._node('span', `#${message.id}`, 'muted'));
      if (own) {
        for (const [label, action] of [
          ['Изменить', 'edit'],
          ['Удалить', 'delete'],
        ]) {
          const button = this._button(label, action, 'text-button');
          button.dataset.id = message.id;
          bottom.append(button);
        }
      }
      article.append(bottom);
      return article;
    }

    _person(person, mode) {
      const row = this._node('div', '', 'person');
      const initials = person.fullName
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('');
      const details = this._node('div');
      details.append(
        this._node('strong', person.fullName),
        this._node('small', `@${person.login} · ${person.phone}`),
      );
      row.append(
        this._node('span', initials, 'avatar'),
        details,
        this._node('span', person.blocked ? 'Заблокирован' : 'Доступен', 'person-tail'),
      );
      if (mode === 'contact' && !person.blocked) {
        const actions = this._node('div', '', 'actions person-actions');
        const chat = this._button('Написать', 'open-person');
        chat.dataset.userId = person.id;
        const call = this._node('a', 'Позвонить', 'button secondary');
        call.href = `tel:${person.phone}`;
        actions.append(chat, call);
        row.append(actions);
      }
      if (mode === 'admin' && person.role !== 'admin') {
        const button = this._button(
          person.blocked ? 'Разблокировать' : 'Заблокировать',
          'toggle-block',
        );
        button.dataset.userId = person.id;
        button.dataset.blocked = String(person.blocked);
        row.append(button);
      }
      return row;
    }

    _renderAdmin(user, users, notifications) {
      if (user?.role !== 'admin') {
        this._set('admin-content', this._node('p', 'Раздел доступен только администратору.'));
        return;
      }
      const list = this._node('div');
      for (const person of users) list.append(this._person(person, 'admin'));
      const heading = this._node('h2', 'Рассылки');
      this._set(
        'admin-content',
        list,
        heading,
        ...notifications.map((notice) =>
          this._node(
            'p',
            `${notice.type === 'advertisement' ? 'Реклама' : 'Уведомление'}: ${notice.description}`,
          ),
        ),
      );
    }

    _renderAccount(user) {
      this._element('guest-account').hidden = Boolean(user);
      this._element('account-content').textContent = user
        ? `Вы вошли как ${user.fullName}.`
        : 'Войдите или создайте новую учётную запись.';
    }

    _attachment(file) {
      const row = this._node('div', '', 'attachment');
      if (file.dataUrl) {
        const link = this._node('a', file.name);
        link.href = file.dataUrl;
        link.download = file.name;
        row.append(link);
      } else {
        row.append(this._node('strong', file.name));
      }
      row.append(this._node('small', `${file.size} байт · ${file.type}`));
      return row;
    }

    _button(label, action, className = 'button secondary') {
      const button = this._node('button', label, className);
      button.type = 'button';
      button.dataset.action = action;
      return button;
    }

    _element(id) {
      return this._document.getElementById(id);
    }
    _set(id, ...children) {
      this._element(id).replaceChildren(...children);
    }
    _node(tag, text = '', className = '') {
      const node = this._document.createElement(tag);
      node.textContent = text;
      if (className) node.className = className;
      return node;
    }
  }

  namespace.MessengerView = MessengerView;
})(window.MessengerLab);
