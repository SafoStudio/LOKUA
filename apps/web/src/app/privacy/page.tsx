import { Screen } from '@/modules/account/screen';
import { publicPageMetadata } from '@/shared/seo/site';

export const metadata = publicPageMetadata({
  path: '/privacy',
  title: 'Політика конфіденційності',
  description: 'Як LOKUA використовує дані акаунта, файли cookie та налаштування приватності.'
});

export default function Page() {
  return (
    <Screen title="Політика конфіденційності">
      <article className="form-stack">
        <h2 className="text-xl font-semibold">Акаунт і профіль</h2>
        <p>
          LOKUA використовує електронну пошту для входу, підтвердження акаунта і службових
          повідомлень. Дата народження потрібна для визначення віку та доступу до подій. Ім’я, фото,
          місто й інтереси формують вашу анкету.
        </p>
        <h2 className="text-xl font-semibold">Вхід і місце зустрічі</h2>
        <p>
          Сесія зберігається у файлах cookie. Для входу з ключем доступу пристрій підтверджує
          володіння ключем. Публічна карта показує приблизне місце події. Точна адреса або
          онлайн-посилання доступні залежно від ролі й статусу участі.
        </p>
        <h2 className="text-xl font-semibold">Ваші налаштування</h2>
        <p>
          У кабінеті можна змінити дані профілю й фотографії. Дату народження змінює адміністратор
          за запитом. Після запиту на видалення акаунта діє 30-денний період відновлення.
        </p>
      </article>
    </Screen>
  );
}
