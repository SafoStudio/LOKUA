'use client';
import { useState } from 'react';
import { api, useAction, useResource, type Envelope } from '@/shared/api/member';
import { endpoints } from '@/shared/api/backend/endpoints';
import { Input, Button, Checkbox } from '@/shared/ui/controls';
import { Disclosure, Reveal } from '@/shared/ui/disclosure';
import { Select } from '@/shared/ui/select';
import { useSeasonTheme } from '@/shared/ui/season-sync';
import { parseSeasonPreference } from '@/shared/styles/season';
export function AccountPreferences() {
  const { preference, setPreference } = useSeasonTheme();
  const pref = useResource<Envelope<{ emailEnabled: boolean }>>(
    endpoints.notifications.notificationsPreferences
  );
  const update = useAction();
  const deletion = useAction();
  const [sent, setSent] = useState(false);
  const [emailPreference, setEmailPreference] = useState<boolean>();
  return (
    <section className="section-rule form-stack">
      <h2 className="editorial-title text-3xl">Налаштування акаунта</h2>
      <label className="grid gap-1.5 sm:max-w-sm">
        Тема оформлення
        <Select
          value={preference}
          onChange={(event) => setPreference(parseSeasonPreference(event.target.value))}
        >
          <option value="auto">Автоматично (за сезоном)</option>
          <option value="winter">Зима — синя</option>
          <option value="spring">Весна — зелена</option>
          <option value="summer">Літо — золотиста</option>
          <option value="autumn">Осінь — теракотова</option>
        </Select>
        <small className="text-muted">Автоматична тема змінюється разом із порою року.</small>
      </label>
      {pref.data ? (
        <label className="flex items-center gap-2">
          <Checkbox
            checked={emailPreference ?? pref.data.data.emailEnabled}
            disabled={update.pending}
            onChange={(e) => {
              const emailEnabled = e.target.checked;
              const previous = emailPreference;
              setEmailPreference(emailEnabled);
              void update.run(async () => {
                try {
                  await api(endpoints.notifications.notificationsPreferences, 'PATCH', {
                    emailEnabled
                  });
                } catch (error) {
                  setEmailPreference(previous);
                  throw error;
                }
              });
            }}
          />
          Отримувати сповіщення про події поштою
        </label>
      ) : (
        pref.error && <Button onClick={pref.reload}>Повторити завантаження налаштувань</Button>
      )}
      {update.error && <p role="alert">{update.error}</p>}
      <Button
        disabled={update.pending}
        onClick={() =>
          update.run(async () => {
            await api(endpoints.auth.authLogoutAll, 'POST');
            location.replace('/');
          })
        }
      >
        Вийти на всіх пристроях
      </Button>
      <Disclosure triggerClassName="py-2" title="Видалити акаунт">
        <div className="form-stack">
          <p>
            Майбутні події, які ви організовуєте, буде скасовано. Для відновлення акаунта є 30 днів.
          </p>
          <Button
            disabled={deletion.pending}
            onClick={() =>
              deletion.run(async () => {
                await api(endpoints.accountDeletion.authAccountDeletionCode, 'POST');
                setSent(true);
              })
            }
          >
            {sent ? 'Надіслати код повторно' : 'Отримати код підтвердження'}
          </Button>
          {sent && (
            <Reveal>
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = String(new FormData(e.currentTarget).get('code')).trim();
                  void deletion.run(async () => {
                    await api(
                      endpoints.accountDeletion.authAccount,
                      'DELETE',
                      { proof: { method: 'email', code } },
                      false
                    );
                    location.replace('/account/restore');
                  });
                }}
              >
                <label>
                  Код із листа
                  <Input name="code" required autoComplete="one-time-code" />
                </label>
                <Button type="submit" disabled={deletion.pending}>
                  Підтвердити видалення акаунта
                </Button>
              </form>
            </Reveal>
          )}
          {deletion.error && <p role="alert">{deletion.error}</p>}
        </div>
      </Disclosure>
    </section>
  );
}
