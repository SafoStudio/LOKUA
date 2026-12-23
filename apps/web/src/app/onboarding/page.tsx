'use client';
import { uk } from '@/shared/i18n/uk';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { Gate, safeReturn, useSession } from '@/modules/account/session';
import {
  Interests, PhotoField, DictionarySelect, OptionalProfileFields, readOptionalProfile
} from '@/modules/account/profile-fields';
import { Input, Button } from '@/shared/ui/controls';
import { useNotifications } from '@/shared/ui/notifications';
import { api, ApiError, useResource, useAction, upload, type Envelope } from '@/shared/api/member';
const steps = ['DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS', 'OPTIONAL'];
const nameLengthHint = 'Введіть ім’я завдовжки від 2 до 50 символів.';
const titles = [
  'Дата народження',
  'Як вас упізнати?',
  'Ваше місто',
  'Що вам цікаво?',
  'Кілька слів про себе'
];
type State = {
  currentStep: string;
  completedAt: string | null;
  name: string | null;
  bio: string | null;
  languages: string[] | null;
  socialLinks: Record<string, string> | null;
};
function Steps({ next }: { next: string }) {
  const { user } = useSession();
  const state = useResource<Envelope<State>>('/api/v1/onboarding/state');
  const notify = useNotifications();
  const action = useAction((message) => notify({ kind: 'error', message }));
  const nameInput = useRef<HTMLInputElement>(null);
  const [nameError, setNameError] = useState('');
  const [hasPhoto, setHasPhoto] = useState(false);
  const uploadedPhoto = useRef<{ file: File; url: string } | null>(null);
  const step = state.data?.data.currentStep;
  if (!step && !state.error) return null;
  if (!step)
    return (
      <p>
        {state.error} {state.error && <Button onClick={state.reload}>Повторити</Button>}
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
        if (state.loading) return;
        const f = new FormData(e.currentTarget);
        void action.run(async () => {
          notify(null);
          const base = '/api/v1/onboarding/';
          if (step === 'DATE_OF_BIRTH')
            await api(base + 'date-of-birth', 'POST', { birthDate: f.get('birthDate') });
          if (step === 'PROFILE') {
            const name = String(f.get('name') ?? '').trim();
            if (name.length < 2) {
              setNameError(nameLengthHint);
              nameInput.current?.focus();
              throw new ApiError(400, nameLengthHint);
            }
            const file = f.get('photo') as File;
            const mainPhotoUrl =
              uploadedPhoto.current?.file === file
                ? uploadedPhoto.current.url
                : await upload(file, 'PROFILE');
            uploadedPhoto.current = null;
            try {
              await api(base + 'profile', 'POST', { name, mainPhotoUrl });
            } catch (error) {
              if (error instanceof ApiError && error.code === 'CONTENT_REJECTED') {
                uploadedPhoto.current = { file, url: mainPhotoUrl };
                const hint =
                  'Ім’я не пройшло модерацію. Перевірте написання або спробуйте український варіант.';
                setNameError(hint);
                nameInput.current?.focus();
                throw new ApiError(422, hint);
              }
              throw error;
            }
          }
          if (step === 'CITY') await api(base + 'city', 'POST', { cityId: f.get('cityId') });
          if (step === 'INTERESTS') {
            if (f.getAll('interestIds').length < 3)
              throw new ApiError(400, 'Оберіть щонайменше три інтереси.');
            await api(base + 'interests', 'POST', { interestIds: f.getAll('interestIds') });
          }
          if (index >= 4 || step === 'COMPLETED') {
            if (step === 'OPTIONAL') {
              const optional = readOptionalProfile(f);
              if (optional.bio || optional.languages?.length || Object.keys(optional.socialLinks ?? {}).length) {
                await api(base + 'optional', 'POST', optional);
              }
            }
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
            <Input
              ref={nameInput}
              name="name"
              minLength={2}
              maxLength={50}
              defaultValue={user?.name}
              required
              readOnly={action.pending}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? 'name-error' : undefined}
              onInvalid={(event) => {
                event.preventDefault();
                setNameError(nameLengthHint);
                notify({ kind: 'error', message: nameLengthHint });
                event.currentTarget.focus();
              }}
              onChange={() => {
                if (nameError) {
                  setNameError('');
                  notify(null);
                }
              }}
            />
            {nameError && (
              <small id="name-error" className="text-red-800">
                {nameError}
              </small>
            )}
          </label>
          <PhotoField required onChoose={setHasPhoto} />
        </>
      )}
      {index === 2 && <DictionarySelect kind="cities" name="cityId" />}
      {index === 3 && <Interests />}
      {index === 4 && <OptionalProfileFields initial={state.data?.data} />}
      <button
        className="primary-action"
        disabled={action.pending || state.loading || (index === 1 && !hasPhoto)}
      >
        {index < 0 || index === 4 ? uk.action.finish : uk.action.next}
      </button>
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
