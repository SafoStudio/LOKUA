import { createHash } from 'node:crypto';

// Keep the namespace used by the historical seed for the three existing demo accounts.
export function demoId(key: string): string {
  const hex = createHash('md5').update(`lokua-demo:${key}`).digest('hex').split('');
  hex[12] = '3';
  hex[16] = ((Number.parseInt(hex[16], 16) & 3) | 8).toString(16);
  const value = hex.join('');
  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20)
  ].join('-');
}

export const demoPassword = 'LokuaDemo2026!';
export const demoUsers = [
  { key: 'admin', name: 'Адміністратор LOKUA', role: 'ADMIN', age: 36 },
  { key: 'moderator', name: 'Модератор LOKUA', role: 'MODERATOR', age: 33 },
  { key: 'user', name: 'Користувач LOKUA', role: 'USER', age: 31 },
  { key: 'host-kyiv', name: 'Олена — організаторка', role: 'USER', age: 29 },
  { key: 'host-lviv', name: 'Тарас — організатор', role: 'USER', age: 32 },
  { key: 'host-odesa', name: 'Марія — організаторка', role: 'USER', age: 27 },
  { key: 'anna', name: 'Анна', role: 'USER', age: 24 },
  { key: 'bohdan', name: 'Богдан', role: 'USER', age: 26 },
  { key: 'teen16', name: 'Софія — 16+', role: 'USER', age: 16 },
  { key: 'teen14', name: 'Андрій — 14+', role: 'USER', age: 14 }
] as const;

type Timing =
  | 'soon'
  | 'tomorrow'
  | 'weekend'
  | 'week'
  | 'fortnight'
  | 'month'
  | 'three-weeks'
  | 'ongoing'
  | 'yesterday'
  | 'three-days'
  | 'ten-days'
  | 'draft';

export interface DemoScenario {
  key: string;
  title: string;
  description?: string;
  category: string;
  city: 'kyiv' | 'lviv' | 'odesa';
  timing: Timing;
  online?: boolean;
  request?: boolean;
  full?: boolean;
  paid?: boolean;
  hidden?: boolean;
  cancelled?: boolean;
  age?: 'SIXTEEN_PLUS' | 'EIGHTEEN_PLUS';
  interest: string;
}

export const demoScenarios: DemoScenario[] = [
  {
    key: 'run',
    title: 'Ранкове коло й кава після фінішу',
    description:
      'Біжимо п’ять кілометрів у розмовному темпі. Після фінішу зайдемо на каву — можна прийти й на свою першу пробіжку.',
    category: 'sport',
    city: 'kyiv',
    timing: 'soon',
    interest: 'біг'
  },
  {
    key: 'requests',
    title: 'Настільний вечір для нової компанії',
    description:
      'Розкладемо «Каркасон» і зіграємо кілька коротких партій. Правила поясню за столом, досвід не потрібен.',
    category: 'board-games',
    city: 'kyiv',
    timing: 'tomorrow',
    request: true,
    interest: 'настільні ігри'
  },
  {
    key: 'full',
    title: 'Акустичний вечір у малому колі',
    description:
      'Збираємо компанію на камерний виступ. Після останньої пісні залишимося обговорити улюблені композиції.',
    category: 'music',
    city: 'kyiv',
    timing: 'weekend',
    request: true,
    full: true,
    paid: true,
    interest: 'концерти'
  },
  {
    key: 'weekend',
    title: 'Фотопрогулянка старим Подолом',
    description:
      'Шукаємо світло у двориках і фотографуємо деталі фасадів. Беріть камеру або телефон, наприкінці оберемо по одному кадру.',
    category: 'art',
    city: 'kyiv',
    timing: 'weekend',
    interest: 'фотографія'
  },
  {
    key: 'online',
    title: 'Фронтенд за чашкою кави',
    description:
      'Покажемо по одному маленькому проєкту й обговоримо, як його покращити. Початківцям теж раді.',
    category: 'it',
    city: 'kyiv',
    timing: 'week',
    online: true,
    interest: 'it'
  },
  {
    key: 'adult',
    title: 'Кіноклуб 18+: обговорення фільму',
    category: 'other',
    city: 'kyiv',
    timing: 'fortnight',
    age: 'EIGHTEEN_PLUS',
    interest: 'кіно'
  },
  {
    key: 'month',
    title: 'Збираємо книжки для спільної полиці',
    description:
      'Розсортуємо книжки й підпишемо рекомендації майбутнім читачам. Можна принести свою улюблену книжку або просто долучитися до команди.',
    category: 'other',
    city: 'kyiv',
    timing: 'month',
    interest: 'волонтерство'
  },
  {
    key: 'kyiv-sketch',
    title: 'Міський скетчбук: малюємо за кавою',
    description:
      'Сядемо біля вікна й намалюємо кілька швидких замальовок вулиці. Візьміть блокнот та олівець, рештою поділимося.',
    category: 'art',
    city: 'kyiv',
    timing: 'three-weeks',
    interest: 'скетчинг'
  },
  {
    key: 'kyiv-books',
    title: 'Книжковий обмін на Подолі',
    description:
      'Принесіть одну книжку, яку хочете передати далі. За кавою познайомимося й розкажемо, чому обрали саме її.',
    category: 'education',
    city: 'kyiv',
    timing: 'month',
    interest: 'книги'
  },
  {
    key: 'hidden',
    title: 'Прихована модерацією демоподія',
    category: 'other',
    city: 'kyiv',
    timing: 'week',
    hidden: true,
    interest: 'кава'
  },
  {
    key: 'lviv-coffee',
    title: 'Знайомства за кавою у Львові',
    category: 'food',
    city: 'lviv',
    timing: 'tomorrow',
    interest: 'кава'
  },
  {
    key: 'lviv-art',
    title: 'Скетчинг для початківців',
    category: 'art',
    city: 'lviv',
    timing: 'weekend',
    paid: true,
    interest: 'скетчинг'
  },
  {
    key: 'lviv16',
    title: 'Молодіжний книжковий клуб 16+',
    category: 'education',
    city: 'lviv',
    timing: 'week',
    age: 'SIXTEEN_PLUS',
    interest: 'книги'
  },
  {
    key: 'lviv-online',
    title: 'Онлайн-клуб мандрівників',
    category: 'other',
    city: 'lviv',
    timing: 'fortnight',
    online: true,
    request: true,
    interest: 'подорожі'
  },
  {
    key: 'odesa-yoga',
    title: 'Йога біля моря',
    category: 'sport',
    city: 'odesa',
    timing: 'tomorrow',
    interest: 'йога'
  },
  {
    key: 'odesa-food',
    title: 'Кулінарна майстерня',
    category: 'food',
    city: 'odesa',
    timing: 'week',
    request: true,
    paid: true,
    interest: 'кулінарія'
  },
  {
    key: 'odesa-bike',
    title: 'Велопрогулянка через два тижні',
    category: 'sport',
    city: 'odesa',
    timing: 'fortnight',
    interest: 'велосипед'
  },
  {
    key: 'ongoing',
    title: 'Зустріч, яка відбувається зараз',
    category: 'other',
    city: 'kyiv',
    timing: 'ongoing',
    interest: 'кава'
  },
  {
    key: 'recent',
    title: 'Вчорашня зустріч із відгуками',
    category: 'board-games',
    city: 'kyiv',
    timing: 'yesterday',
    interest: 'настільні ігри'
  },
  {
    key: 'reviewable',
    title: 'Зустріч три дні тому: можна залишити відгук',
    category: 'education',
    city: 'kyiv',
    timing: 'three-days',
    online: true,
    interest: 'книги'
  },
  {
    key: 'old',
    title: 'Архівна зустріч: строк відгуків минув',
    category: 'art',
    city: 'lviv',
    timing: 'ten-days',
    interest: 'фотографія'
  },
  {
    key: 'draft',
    title: 'Чернетка майбутньої зустрічі',
    category: 'other',
    city: 'kyiv',
    timing: 'draft',
    online: true,
    interest: 'кава'
  },
  {
    key: 'cancelled',
    title: 'Скасована зустріч із причиною',
    category: 'music',
    city: 'odesa',
    timing: 'week',
    cancelled: true,
    interest: 'концерти'
  }
];

export const scenarioTag = (scenario: DemoScenario) => `demo-${scenario.key}`;

export function demoSchedule(scenario: DemoScenario, now: Date) {
  const hour = 3_600_000;
  let start: Date | null;
  if (scenario.timing === 'draft') start = null;
  else if (scenario.timing === 'soon') start = new Date(now.getTime() + 3 * hour);
  else if (scenario.timing === 'ongoing') start = new Date(now.getTime() - hour);
  else if (['yesterday', 'three-days', 'ten-days'].includes(scenario.timing)) {
    const days = scenario.timing === 'yesterday' ? 1 : scenario.timing === 'three-days' ? 3 : 10;
    start = new Date(now.getTime() - days * 24 * hour);
  } else {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric'
    }).formatToParts(now);
    const part = (type: string) => Number(parts.find((item) => item.type === type)!.value);
    const day = new Date(Date.UTC(part('year'), part('month') - 1, part('day'), 16));
    let offset =
      scenario.timing === 'tomorrow'
        ? 1
        : scenario.timing === 'week'
          ? 7
          : scenario.timing === 'fortnight'
            ? 14
            : scenario.timing === 'three-weeks'
              ? 21
              : 30;
    if (scenario.timing === 'weekend') {
      offset = day.getUTCDay() === 0 ? 0 : (6 - day.getUTCDay() + 7) % 7;
      if (day.getTime() + offset * 24 * hour <= now.getTime() + hour) offset += 7;
    }
    start = new Date(day.getTime() + offset * 24 * hour);
  }
  return { start, end: start ? new Date(start.getTime() + 2 * hour) : null };
}
