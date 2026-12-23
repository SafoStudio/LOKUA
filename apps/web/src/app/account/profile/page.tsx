'use client';
import { uk } from '@/shared/i18n/uk';
import { EnrollPasskey } from '@/modules/account/enroll-passkey';
import { BlockSettings } from '@/modules/account/blocks';
import { Credentials } from '@/modules/account/credentials';
import { AccountPreferences } from '@/modules/account/account-preferences';
import Image from 'next/image';
import { useState } from 'react';
import { Screen } from '@/modules/account/screen';
import { Gate } from '@/modules/account/session';
import {
  DictionarySelect, Interests, PhotoField, OptionalProfileFields, readOptionalProfile
} from '@/modules/account/profile-fields';
import { api, useAction, useResource, upload, type Envelope } from '@/shared/api/member';
import { Input, Button } from '@/shared/ui/controls';
type Profile = {
  name: string;
  cityId: string;
  interestIds: string[];
  birthDate: string;
  bio: string | null;
  photoUrls: string[];
  languages: string[] | null;
  socialLinks: Record<string, string> | null;
};
function Edit() {
  const resource = useResource<Envelope<Profile>>('/api/v1/users/me/profile');
  const gallery = useResource<Envelope<{ photoUrls: string[] }>>('/api/v1/users/me/photos');
  const action = useAction();
  const photos = useAction();
  const [notice, setNotice] = useState('');
  const profile = resource.data?.data;
  const p = profile && { ...profile, photoUrls: gallery.data?.data.photoUrls ?? profile.photoUrls };
  if (!p && !resource.error) return null;
  if (!p)
    return (
      <p>
        {resource.error} {resource.error && <Button onClick={resource.reload}>Повторити</Button>}
      </p>
    );
  return (
    <div className="form-stack">
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setNotice('');
          void action.run(async () => {
            await api('/api/v1/users/me/profile', 'PATCH', {
              name: f.get('name'),
              cityId: f.get('cityId'),
              interestIds: f.getAll('interestIds'),
              ...readOptionalProfile(f)
            });
            setNotice('Профіль збережено.');
          });
        }}
      >
        <label>
          Ім’я
          <Input name="name" required defaultValue={p.name} minLength={2} maxLength={50} />
        </label>
        <label>
          Дата народження
          <Input readOnly value={p.birthDate || ''} />
          <small>Змінити можна через підтримку.</small>
        </label>
        <DictionarySelect kind="cities" name="cityId" initial={p.cityId} />
        <Interests initial={p.interestIds} />
        <OptionalProfileFields initial={p} />
        <button className="primary-action" disabled={action.pending}>
          {uk.action.saveChanges}
        </button>
        {action.error && <p role="alert">{action.error}</p>}
      </form>
      <section className="section-rule form-stack">
        <h2 className="editorial-title text-3xl">Фото профілю</h2>
        {p.photoUrls.map((url, i) => (
          <div key={url} className="flex flex-wrap items-center gap-3">
            <Image
              unoptimized
              src={url}
              alt={i ? 'Фото профілю' : 'Головне фото'}
              width="60"
              height="60"
              className="size-16 object-cover"
            />
            {i > 0 && (
              <Button
                disabled={photos.pending}
                onClick={() =>
                  photos.run(async () => {
                    await api('/api/v1/users/me/photos', 'PUT', {
                      photoUrls: [url, ...p.photoUrls.filter((v) => v !== url)]
                    });
                    gallery.reload();
                    resource.reload();
                  })
                }
              >
                Зробити головним
              </Button>
            )}
            {p.photoUrls.length > 1 && (
              <Button
                disabled={photos.pending}
                onClick={() =>
                  photos.run(async () => {
                    await api('/api/v1/users/me/photos', 'PUT', {
                      photoUrls: p.photoUrls.filter((v) => v !== url)
                    });
                    gallery.reload();
                    resource.reload();
                  })
                }
              >
                Прибрати
              </Button>
            )}
          </div>
        ))}
        {p.photoUrls.length < 3 && (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void photos.run(async () => {
                const url = await upload(f.get('photo') as File, 'PROFILE');
                await api('/api/v1/users/me/photos', 'PUT', { photoUrls: [...p.photoUrls, url] });
                gallery.reload();
                resource.reload();
              });
            }}
          >
            <PhotoField required label="Додати фото" />
            <Button type="submit" disabled={photos.pending}>
              Додати
            </Button>
          </form>
        )}
        {photos.error && <p role="alert">{photos.error}</p>}
      </section>
      <EnrollPasskey />
      <Credentials />
      <AccountPreferences />
      <BlockSettings />
      <p role="status">{notice}</p>
    </div>
  );
}
export default function Page() {
  return (
    <Screen title="Редагувати профіль" back="/account" backLabel="До кабінету">
      <Gate next="/account/profile">
        <Edit />
      </Gate>
    </Screen>
  );
}
