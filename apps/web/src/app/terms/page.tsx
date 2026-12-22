import { Screen } from '@/modules/account/screen';
import { publicPageMetadata } from '@/shared/seo/site';

export const metadata = publicPageMetadata({
  path: '/terms',
  title: 'Умови користування',
  description: 'Правила користування афішею LOKUA, створення подій і участі в зустрічах.'
});

export default function Page() {
  return (
    <Screen title="Умови користування">
      <article className="form-stack">
        <p>
          LOKUA допомагає знаходити компанію для подій. Перегляд афіші відкритий для гостей.
          Створювати акаунт і долучатися до подій можна від 14 років, організовувати зустрічі — від
          16 років.
        </p>
        <h2 className="text-xl font-semibold">Участь у зустрічах</h2>
        <p>
          Вказуйте достовірну дату народження та дотримуйтеся вікових обмежень. Для події за заявкою
          місце стає вашим після схвалення організатором. Якщо плани змінилися, скасуйте участь до
          початку.
        </p>
        <h2 className="text-xl font-semibold">Спільнота</h2>
        <p>
          Поважайте приватність інших учасників. Не поширюйте закриті адреси й посилання на
          зустрічі. Спам, образи та небезпечні події можуть бути підставою для скарги й модерації.
        </p>
      </article>
    </Screen>
  );
}
