export const uk = {
  action: {
    back: 'Назад',
    next: 'Далі',
    save: 'Зберегти',
    saveChanges: 'Зберегти зміни',
    cancel: 'Скасувати',
    close: 'Закрити',
    remove: 'Видалити',
    send: 'Надіслати',
    retry: 'Спробувати ще раз',
    finish: 'Завершити'
  },
  accessibility: {
    skipToContent: 'Перейти до основного вмісту',
    dismissNotification: 'Закрити сповіщення',
    loading: 'Завантаження…'
  },
  error: {
    generic: 'Не вдалося виконати дію. Спробуйте ще раз.',
    requestFailed: 'Не вдалося виконати дію.',
    pageTitle: 'Не вдалося завантажити сторінку',
    page: 'Сталася помилка. Спробуйте завантажити сторінку ще раз.',
    missing: 'Запис недоступний або його видалено.',
    rateLimit: 'Забагато спроб. Спробуйте пізніше.',
    unauthorized: 'Перевірте дані для входу або увійдіть повторно.',
    forbidden: 'Ця дія недоступна для вашого акаунта.',
    conflict: 'Дані змінилися. Оновіть сторінку та перевірте статус.',
    invalid: 'Перевірте введені дані та спробуйте ще раз.',
    passkey: 'Вхід із ключем доступу скасовано або ключ недоступний.',
    timeout: 'Час очікування відповіді минув. Спробуйте ще раз.',
    image: 'Оберіть JPG, PNG або WebP до 5 МБ.'
  }
} as const;

export const apiErrors: Readonly<Record<string, string>> = {
  'The organizer can pin at most three reviews': 'Уже закріплено три відгуки. Спершу відкріпіть один у профілі організатора.',
  'Comment posting limit exceeded': 'Можна надіслати до 20 коментарів за годину. Спробуйте пізніше.',
  'Upcoming event limit reached': 'Можна мати до 10 майбутніх опублікованих подій.',
  'Event must start between one hour and six months from now': 'Початок має бути не раніше ніж за годину і не пізніше ніж через шість місяців.',
  'Address could not be geocoded': 'Адресу не знайдено. Уточніть назву вулиці та номер будинку.',
  'Minimum registration age is 14': 'Для реєстрації потрібно мати щонайменше 14 років.',
  'Event assistant is busy. Try again shortly': 'Помічник зараз зайнятий. Спробуйте трохи пізніше.',
  'Image is no longer available; upload it again': 'Зображення більше недоступне. Завантажте його повторно.'
};
