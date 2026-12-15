(function (namespace) {
  'use strict';

  const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

  class MessengerView {
    constructor(document) {
      this._document = document;
    }

    render(state) {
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
      this._set('search-actions', ...(user ? [this._button('Применить фильтр', 'filter')] : []));
      this._set(
        'contact-actions',
        ...(user ? [this._button('Добавить собеседника', 'add-contact')] : []),
      );
      this._element('message-summary').textContent = user
        ? `Показано ${messages.length ? skip + 1 : 0}–${skip + messages.length} из ${total} сообщений`
        : '';
      this._set(
        'messages',
        ...(messages.length
          ? messages.map((message) => this._message(message, user, users))
          : [this._node('p', 'Сообщений по этим условиям нет.', 'empty muted')]),
      );
      this._set(
        'pagination',
        this._node(
          'span',
          `Страница ${Math.floor(skip / top) + 1} из ${Math.max(1, Math.ceil(total / top))}`,
        ),
        this._node('span', `По ${top} сообщений на странице`, 'muted'),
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
          ? contacts.map((person) => this._person(person))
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
          .map((item) => this._node('p', `${item.title} · участников: ${item.memberIds.length}`)),
      );
      if (!chats.some((item) => item.type === 'group'))
        this._set('groups-list', this._node('p', 'Групповых чатов пока нет.', 'muted'));
      this._set(
        'settings-content',
        this._node(
          'p',
          user
            ? `Уведомления: ${settings.notifications ? 'включены' : 'выключены'}`
            : 'Войдите для изменения настроек.',
        ),
        ...(user
          ? [this._node('p', `Компактный вид: ${settings.compact ? 'включён' : 'выключен'}`)]
          : []),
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
        article.append(
          this._node('div', `${file.name} · ${file.size} байт · ${file.type}`, 'attachment'),
        );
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

    _person(person) {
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
      return row;
    }

    _renderAdmin(user, users, notifications) {
      if (user?.role !== 'admin') {
        this._set('admin-content', this._node('p', 'Раздел доступен только администратору.'));
        return;
      }
      const list = this._node('div');
      for (const person of users) list.append(this._person(person));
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
      if (user) {
        this._set('account-content', this._node('p', `Вы вошли как ${user.fullName}.`));
        return;
      }
      const fields = [
        ['ФИО', 'text', 'fullName'],
        ['Телефон', 'tel', 'phone'],
        ['Email', 'email', 'email'],
        ['Логин', 'text', 'login'],
        ['Пароль', 'password', 'password'],
      ].map(([label, type, name]) => {
        const wrapper = this._node('label', label, 'field');
        const input = this._node('input');
        input.type = type;
        input.name = name;
        input.autocomplete = name === 'password' ? 'new-password' : 'off';
        wrapper.append(input);
        return wrapper;
      });
      const form = this._node('div', '', 'form-grid');
      form.append(...fields, this._button('Зарегистрироваться', 'register'));
      this._set('account-content', form);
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
