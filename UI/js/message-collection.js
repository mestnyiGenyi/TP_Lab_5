(function (namespace) {
  'use strict';

  const FIELDS = [
    'id',
    'description',
    'createdAt',
    'author',
    'photoLink',
    'chatId',
    'recipientId',
    'attachments',
  ];
  const IMMUTABLE_FIELDS = ['id', 'author', 'createdAt'];
  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isText = (value) => typeof value === 'string' && value.trim().length > 0;
  const isDate = (value) => value instanceof Date && Number.isFinite(value.getTime());
  const copy = (value) => structuredClone(value);
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  class MessageCollection {
    constructor(objects = []) {
      if (!Array.isArray(objects)) throw new TypeError('Ожидается массив сообщений.');
      this._objects = [];
      if (this.addAll(objects).length > 0) {
        throw new TypeError(
          'Исходная коллекция содержит некорректные сообщения или повторяющиеся id.',
        );
      }
    }

    get size() {
      return this._objects.length;
    }

    validateObj(object) {
      if (!isRecord(object) || Object.keys(object).some((key) => !FIELDS.includes(key)))
        return false;
      if (!isText(object.id) || !isText(object.author) || !isDate(object.createdAt)) return false;
      if (!isText(object.description) || object.description.length >= 200) return false;
      if (!isText(object.chatId)) return false;
      if (object.recipientId !== null && !isText(object.recipientId)) return false;
      if (object.photoLink !== undefined && !this._isPhotoLink(object.photoLink)) return false;
      return (
        Array.isArray(object.attachments) &&
        object.attachments.length <= 3 &&
        object.attachments.reduce((total, file) => total + (file?.size || 0), 0) <=
          window.MessengerConfig.maxAttachmentBytes &&
        object.attachments.every(
          (file) =>
            isRecord(file) &&
            isText(file.name) &&
            isText(file.type) &&
            Number.isSafeInteger(file.size) &&
            file.size >= 0 &&
            file.size <= window.MessengerConfig.maxFileSize &&
            (file.dataUrl === undefined || this._isAttachmentData(file)) &&
            Object.keys(file).every((key) => ['name', 'size', 'type', 'dataUrl'].includes(key)),
        )
      );
    }

    getObj(id) {
      if (!isText(id)) return null;
      const object = this._objects.find((item) => item.id === id);
      return object ? copy(object) : null;
    }

    getObjs(skip = 0, top = 10, filterConfig = {}) {
      if (!Number.isSafeInteger(skip) || skip < 0 || !Number.isSafeInteger(top) || top < 0) {
        throw new TypeError('skip и top должны быть целыми неотрицательными числами.');
      }
      this._validateFilter(filterConfig);
      const { sortBy = 'id', order = 'asc', ...filters } = filterConfig;
      const objects = this._objects.filter((object) =>
        Object.entries(filters).every(([field, condition]) =>
          this._matches(object[field], condition),
        ),
      );
      objects.sort((left, right) => {
        const result = this._compare(left[sortBy], right[sortBy]);
        return (order === 'desc' ? -result : result) || collator.compare(left.id, right.id);
      });
      return copy(objects.slice(skip, skip + top));
    }

    addObj(object) {
      if (!this.validateObj(object) || this._objects.some((item) => item.id === object.id))
        return false;
      this._objects.push(copy(object));
      return true;
    }

    editObj(id, patch) {
      if (!isText(id) || !isRecord(patch) || Object.keys(patch).length === 0) return false;
      if (IMMUTABLE_FIELDS.some((field) => Object.hasOwn(patch, field))) return false;
      const index = this._objects.findIndex((item) => item.id === id);
      if (index < 0) return false;
      const updated = { ...this._objects[index], ...patch };
      if (!this.validateObj(updated)) return false;
      this._objects[index] = copy(updated);
      return true;
    }

    removeObj(id) {
      const index = this._objects.findIndex((item) => item.id === id);
      if (!isText(id) || index < 0) return false;
      this._objects.splice(index, 1);
      return true;
    }

    // Возвращает именно отклонённые объекты, как в типовой коллекции из задания.
    addAll(objects) {
      if (!Array.isArray(objects)) throw new TypeError('Ожидается массив сообщений.');
      return objects.filter((object) => !this.addObj(object));
    }

    clear() {
      this._objects = [];
    }

    _isAttachmentData(file) {
      const safeType =
        /^(text\/plain|image\/(png|jpeg|gif|webp)|application\/(pdf|zip|octet-stream))$/;
      if (!safeType.test(file.type) || typeof file.dataUrl !== 'string') return false;
      const prefix = `data:${file.type};base64,`;
      if (!file.dataUrl.startsWith(prefix)) return false;
      const payload = file.dataUrl.slice(prefix.length);
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return false;
      try {
        return atob(payload).length === file.size;
      } catch {
        return false;
      }
    }

    _isPhotoLink(value) {
      if (!isText(value)) return false;
      try {
        return ['https:', 'http:'].includes(new URL(value).protocol);
      } catch {
        return false;
      }
    }

    _validateFilter(config) {
      if (!isRecord(config)) throw new TypeError('Фильтр должен быть объектом.');
      for (const [field, condition] of Object.entries(config)) {
        if (field === 'sortBy' && FIELDS.includes(condition)) continue;
        if (field === 'order' && ['asc', 'desc'].includes(condition)) continue;
        if (!FIELDS.includes(field)) throw new TypeError(`Неизвестный параметр фильтра: ${field}`);
        if (condition === undefined || typeof condition === 'function')
          throw new TypeError('Некорректное условие.');
        if (isRecord(condition) && !(condition instanceof Date)) {
          const keys = Object.keys(condition);
          if (
            keys.length === 0 ||
            keys.some((key) => !['eq', 'contains', 'from', 'to'].includes(key))
          ) {
            throw new TypeError('Допустимые условия: eq, contains, from, to.');
          }
          if (Object.hasOwn(condition, 'contains') && typeof condition.contains !== 'string') {
            throw new TypeError('contains должен быть строкой.');
          }
          for (const key of ['from', 'to']) {
            if (Object.hasOwn(condition, key) && field === 'createdAt' && !isDate(condition[key])) {
              throw new TypeError('Границы createdAt должны иметь тип Date.');
            }
          }
        } else if (field === 'createdAt' && !isDate(condition)) {
          throw new TypeError('createdAt должен иметь тип Date.');
        }
      }
    }

    _matches(value, condition) {
      if (isRecord(condition) && !(condition instanceof Date)) {
        return Object.entries(condition).every(([operator, expected]) => {
          if (operator === 'eq') return this._compare(value, expected) === 0;
          if (operator === 'contains') return this._text(value).includes(this._text(expected));
          if (operator === 'from') return this._compare(value, expected) >= 0;
          return this._compare(value, expected) <= 0;
        });
      }
      if (typeof condition === 'string') return this._text(value).includes(this._text(condition));
      return this._compare(value, condition) === 0;
    }

    _text(value) {
      if (value === undefined || value === null) return '';
      return (typeof value === 'object' ? JSON.stringify(value) : String(value)).toLocaleLowerCase(
        'ru',
      );
    }

    _compare(left, right) {
      if (left instanceof Date && right instanceof Date) return left.getTime() - right.getTime();
      if (typeof left === 'number' && typeof right === 'number') return left - right;
      if (left === right) return 0;
      if (left === undefined || left === null) return -1;
      if (right === undefined || right === null) return 1;
      return collator.compare(this._text(left), this._text(right));
    }
  }

  namespace.MessageCollection = MessageCollection;
})((window.MessengerLab = window.MessengerLab || {}));
