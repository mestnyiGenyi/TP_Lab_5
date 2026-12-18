(function (namespace) {
  'use strict';

  class MessengerController {
    constructor(document, api, view) {
      this._document = document;
      this._api = api;
      this._view = view;
      this._pending = new WeakSet();
    }

    bind() {
      // Делегирование: обработчики остаются на документе при полной перерисовке списков.
      this._document.addEventListener('submit', (event) => this._submit(event));
      this._document.addEventListener('click', (event) => this._click(event));
    }

    async _submit(event) {
      const form = event.target.closest('form[data-form]');
      if (!form) return;
      event.preventDefault();
      if (this._pending.has(form) || !form.reportValidity()) return;
      this._pending.add(form);
      const buttons = [...form.querySelectorAll('button[type="submit"]')];
      buttons.forEach((button) => {
        button.disabled = true;
      });
      try {
        const data = new FormData(form);
        switch (form.dataset.form) {
          case 'login': {
            const success = await this._api.login(data.get('login').trim(), data.get('password'));
            if (success) {
              form.reset();
              location.hash = 'home';
            } else {
              this._view.showNotice(
                'Неверный логин или пароль, либо учётная запись заблокирована.',
                false,
              );
            }
            break;
          }
          case 'register': {
            const user = await this._api.registerUser(Object.fromEntries(data));
            if (!user)
              throw new Error('Проверьте поля: логин, телефон и email должны быть уникальны.');
            form.reset();
            await this._api.login(data.get('login'), data.get('password'));
            location.hash = 'contacts';
            break;
          }
          case 'send': {
            const attachments = await this._readFiles(form.elements.attachments.files);
            if (this._api.sendMessage(data.get('description').trim(), attachments)) {
              form.reset();
              this._api.showLatest();
              this._view.showNotice('Сообщение отправлено.');
              this._document.getElementById('composer').scrollIntoView({ block: 'nearest' });
            }
            break;
          }
          case 'edit': {
            const patch = { description: data.get('description').trim() };
            if (data.has('removeAttachments')) patch.attachments = [];
            if (this._api.editObj(data.get('id'), patch)) form.closest('dialog').close();
            break;
          }
          case 'delete': {
            if (this._api.removeObj(data.get('id'))) form.closest('dialog').close();
            break;
          }
          case 'filter': {
            const filters = { sortBy: data.get('sortBy'), order: data.get('order') };
            if (data.get('description').trim())
              filters.description = data.get('description').trim();
            if (data.get('author')) filters.author = { eq: data.get('author') };
            const from = data.get('dateFrom');
            const to = data.get('dateTo');
            if (from && to && from > to)
              throw new Error('Дата начала не может быть позже даты окончания.');
            if (from || to) {
              filters.createdAt = {};
              if (from) filters.createdAt.from = new Date(`${from}T00:00:00`);
              if (to) filters.createdAt.to = new Date(`${to}T23:59:59.999`);
            }
            this._api.showMessages(filters);
            break;
          }
          case 'contact': {
            if (this._api.addContact(data.get('query').trim())) form.reset();
            break;
          }
          case 'find-user': {
            const user = this._api.findUser(data.get('query').trim());
            if (!user || !this._api.startDirectChat(user.id))
              throw new Error('Собеседник не найден или недоступен.');
            form.reset();
            break;
          }
          case 'group': {
            const id = this._api.createGroup(data.get('title').trim(), data.getAll('memberIds'));
            if (!id) throw new Error('Введите название и выберите минимум двух участников.');
            form.reset();
            this._view.showNotice('Групповой чат создан.');
            break;
          }
          case 'settings': {
            this._api.updateSettings({
              notifications: data.has('notifications'),
              compact: data.has('compact'),
            });
            break;
          }
          case 'call': {
            const result = this._api.recordCall(
              data.get('recipientId'),
              Number(data.get('duration')),
              data.get('status'),
            );
            if (!result)
              throw new Error(
                'Проверьте собеседника и длительность. У пропущенного или отменённого звонка длительность равна нулю.',
              );
            form.reset();
            break;
          }
          case 'broadcast': {
            if (this._api.broadcast(data.get('description').trim(), data.get('type'))) form.reset();
            break;
          }
          case 'version': {
            if (this._api.updateVersion(data.get('version').trim())) form.reset();
            break;
          }
        }
      } catch (error) {
        this._view.showNotice(error.message || 'Не удалось выполнить действие.', false);
      } finally {
        buttons.forEach((button) => {
          button.disabled = false;
        });
        this._pending.delete(form);
      }
    }

    _click(event) {
      const target = event.target.closest('[data-action], [data-chat-id]');
      if (!target || target.disabled) return;
      if (target.dataset.chatId) {
        event.preventDefault();
        this._api.openChat(target.dataset.chatId);
        return;
      }
      switch (target.dataset.action) {
        case 'logout':
          this._api.logout();
          location.hash = 'login';
          break;
        case 'load-more':
          this._api.loadMore();
          break;
        case 'first-page':
        case 'reset-filter':
          this._api.showMessages({});
          break;
        case 'open-person':
          this._api.startDirectChat(target.dataset.userId);
          break;
        case 'toggle-block':
          this._api.blockUser(target.dataset.userId, target.dataset.blocked !== 'true');
          break;
        case 'close-dialog':
          target.closest('dialog').close();
          break;
        case 'edit': {
          const message = this._api.getObj(target.dataset.id);
          if (!message || message.author !== this._api.getState().user?.login) return;
          const dialog = this._document.getElementById('message-dialog');
          dialog.querySelector('form').reset();
          dialog.querySelector('[name="id"]').value = message.id;
          dialog.querySelector('[name="description"]').value = message.description;
          dialog.showModal();
          break;
        }
        case 'delete': {
          const message = this._api.getObj(target.dataset.id);
          if (!message || message.author !== this._api.getState().user?.login) return;
          const dialog = this._document.getElementById('delete-dialog');
          dialog.querySelector('[name="id"]').value = message.id;
          dialog.showModal();
          break;
        }
        case 'reset-storage': {
          if (
            !window.confirm(
              'Удалить все сохранённые на этом устройстве переписки, настройки и новые учётные записи?',
            )
          )
            return;
          try {
            window.localStorage.removeItem(window.MessengerConfig.storageKey);
            location.reload();
          } catch {
            this._view.showNotice('Браузер не разрешил удалить сохранение.', false);
          }
          break;
        }
      }
    }

    async _readFiles(files) {
      const selected = [...files];
      const config = window.MessengerConfig;
      if (
        selected.length > 3 ||
        selected.some((file) => file.size > config.maxFileSize) ||
        selected.reduce((total, file) => total + file.size, 0) > config.maxAttachmentBytes
      ) {
        throw new Error('Можно прикрепить до 3 файлов: до 256 КБ каждый и до 512 КБ вместе.');
      }
      return Promise.all(
        selected.map(async (file) => {
          const allowed =
            /^(text\/plain|image\/(png|jpeg|gif|webp)|application\/(pdf|zip|octet-stream))$/;
          const type = allowed.test(file.type) ? file.type : 'application/octet-stream';
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
            reader.readAsDataURL(new Blob([file], { type }));
          });
          return { name: file.name, size: file.size, type, dataUrl };
        }),
      );
    }
  }

  namespace.MessengerController = MessengerController;
})(window.MessengerLab);
