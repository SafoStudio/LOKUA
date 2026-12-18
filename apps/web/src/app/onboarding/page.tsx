'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { Gate, safeReturn, useSession } from '@/modules/account/session';
import { Interests, PhotoField, DictionarySelect } from '@/modules/account/profile-fields';
import { Input, Button } from '@/shared/ui/controls';
import { api, ApiError, useResource, useAction, upload, type Envelope } from '@/shared/api/member';
const steps = ['DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS', 'OPTIONAL'];
const titles = [
  'Дата народження',
  'Як вас упізнати?',
  'Ваше місто',
  'Що вам цікаво?',
  'Кілька слів про себе'
];
type State = { currentStep: string; completedAt: string | null; name: string | null };
function Steps({ next }: { next: string }) {
  const { user } = useSession();
  const state = useResource<Envelope<State>>('/api/v1/onboarding/state');
  const action = useAction();
  const [hasPhoto, setHasPhoto] = useState(false);
  const step = state.data?.data.currentStep;
  if (!step)
    return (
      <p>
        {state.error || 'Завантажуємо анкету…'}{' '}
        {state.error && <Button onClick={state.reload}>Повторити</Button>}
      </p>
    );
  if (user?.onboardingCompleted || state.data?.data.completedAt)
    return (
      <a className="action-link" href={next}>
        Продовжити
      </a>
    );
  const index = steps.indexOf(step);
  return (
    <form
      key={step}
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void action.run(async () => {
          const base = '/api/v1/onboarding/';
          if (step === 'DATE_OF_BIRTH')
            await api(base + 'date-of-birth', 'POST', { birthDate: f.get('birthDate') });
          if (step === 'PROFILE')
            await api(base + 'profile', 'POST', {
              name: f.get('name'),
              mainPhotoUrl: await upload(f.get('photo') as File, 'PROFILE')
            });
          if (step === 'CITY') await api(base + 'city', 'POST', { cityId: f.get('cityId') });
          if (step === 'INTERESTS') {
            if (f.getAll('interestIds').length < 3)
              throw new ApiError(400, 'Оберіть щонайменше три інтереси.');
            await api(base + 'interests', 'POST', { interestIds: f.getAll('interestIds') });
          }
          if (index >= 4 || step === 'COMPLETED') {
            if (f.get('bio')) await api(base + 'optional', 'POST', { bio: f.get('bio') });
            await api(base + 'complete', 'POST');
            location.replace(next);
            return;
          }
          state.reload();
        });
      }}
    >
      <p className="text-sm text-muted">Крок {index < 0 ? 5 : index + 1} із 5</p>
      <h2 className="editorial-title text-3xl">{titles[index] || 'Завершити анкету'}</h2>
      {index === 0 && (
        <label>
          Дата народження
          <Input type="date" name="birthDate" required />
          <small>Участь від 14 років, створення подій — від 16.</small>
        </label>
      )}
      {index === 1 && (
        <>
          <label>
            Ім’я
            <Input name="name" minLength={2} maxLength={50} defaultValue={user?.name} required />
          </label>
          <PhotoField required onChoose={setHasPhoto} />
        </>
      )}
      {index === 2 && <DictionarySelect kind="cities" name="cityId" />}
      {index === 3 && <Interests />}
      {index === 4 && (
        <label>
          Про себе · необов’язково
          <textarea name="bio" maxLength={300} />
        </label>
      )}
      <button className="primary-action" disabled={action.pending || (index === 1 && !hasPhoto)}>
        {index < 0 || index === 4 ? 'Завершити' : 'Далі'}
      </button>
      {action.error && <p role="alert">{action.error}</p>}
    </form>
  );
}
export default function Page() {
  const next = safeReturn(useSearchParams().get('next') ?? '/');
  return (
    <Screen title="Ваша анкета">
      <Gate next={next} setup>
        <Steps next={next} />
      </Gate>
    </Screen>
  );
}
