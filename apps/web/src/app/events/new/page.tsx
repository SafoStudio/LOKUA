'use client';
import { uk } from '@/shared/i18n/uk';
import { instant, kyivTime, zone } from '@/modules/events/api/kyiv-time';
import { useState, useRef, type ChangeEvent } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import { Screen } from '@/modules/account/screen';
import { Gate, useSession } from '@/modules/account/session';
import { DictionarySelect } from '@/modules/account/profile-fields';
import { api, useAction, useResource, upload, ApiError, type Envelope } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
import { VenuePicker } from '@/modules/events/ui/venue-picker';
import { citiesSchema, type MapCity } from '@/modules/events/api/event-schemas';
import { eventPath } from '@/modules/events/api/event-link';
import { FittedHeading } from '@/shared/ui/fitted-heading';
import { Select } from '@/shared/ui/select';
import {
  EventDraftAssistant,
  type EventSuggestion
} from '@/modules/events/ui/event-draft-assistant';

type Draft = {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  format: string;
  primaryLocationId: string | null;
  onlineUrl: string | null;
  tags: string[];
  coverUrl: string | null;
  mediaUrls: string[];
  capacityLimit: number | null;
  ageRestriction: string;
  participationMode: string;
  itemsToBring: string | null;
  priceText: string | null;
  firstStartsAt: string | null;
  firstEndsAt: string | null;
  status: string;
  organizer?: { id: string | null };
  approvedParticipantCount?: number;
  location?: { address?: string; name?: string; cityId?: string } | null;
};
type Place = {
  formattedAddress: string;
  coordinates: { latitude: number; longitude: number };
  provider: string;
  providerPlaceId?: string | null;
};
const sections = ['Основне', 'Коли й де', 'Учасники', 'Перегляд'];
function EventPhotoInput({ name, label }: { name: 'cover' | 'media'; label: string }) {
  const [filenames, setFilenames] = useState<string[]>([]);
  const multiple = name === 'media';
  return (
    <label className="grid min-w-0 gap-1">
      <span>{label}</span>
      <span className="relative flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 border border-rule px-3 py-2 focus-within:outline-2 focus-within:outline-accent">
        <input
          className="sr-only"
          type="file"
          name={name}
          aria-label={label}
          aria-describedby={name + '-selection'}
          accept="image/jpeg,image/png,image/webp"
          multiple={multiple}
          onChange={(event) =>
            setFilenames(Array.from(event.target.files ?? [], (file) => file.name))
          }
        />
        <span className="font-medium text-accent">{multiple ? 'Обрати файли' : 'Обрати файл'}</span>
        <span id={name + '-selection'} className="min-w-0 wrap-break-word text-sm text-muted">
          {filenames.length
            ? filenames.join(', ')
            : multiple
              ? 'Файли не вибрано'
              : 'Файл не вибрано'}
        </span>
      </span>
    </label>
  );
}

function Editor({ draft }: { draft?: Draft }) {
  const router = useRouter();
  const { user } = useSession();
  const action = useAction();
  const search = useAction();
  const [step, move] = useState(0);
  const [suggestion, setSuggestion] = useState<EventSuggestion>();
  const [edits, setEdits] = useState<Partial<Record<keyof EventSuggestion['fields'], string>>>({});
  const fields = suggestion?.fields;
  function edit(key: keyof EventSuggestion['fields'], value: string) {
    setEdits((previous) => ({ ...previous, [key]: value }));
  }
  function field(key: Exclude<keyof EventSuggestion['fields'], 'isFree'>, fallback = '') {
    const suggested = key === 'priceText' && fields?.isFree ? '' : fields?.[key];
    return {
      value: edits[key] ?? String(draft?.[key] ?? suggested ?? fallback),
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        edit(key, event.target.value)
    };
  }
  const published = !!draft && draft.status !== 'DRAFT';
  const restricted = published && (draft.approvedParticipantCount ?? 0) > 0;
  const format = field('format', 'OFFLINE').value;
  const [city, setCity] = useState(draft?.location?.cityId || '');
  const [placeName, setPlaceName] = useState(draft?.location?.name || '');
  const [address, setAddress] = useState(draft?.location?.address || '');
  const [place, setPlace] = useState<Place | null>(null);
  const [locationId, setLocationId] = useState(
    draft?.primaryLocationId || (published && draft.format === 'OFFLINE' ? 'unchanged' : '')
  );
  const searchVersion = useRef(0);
  const cities = useResource<Envelope<MapCity[]>>('/api/v1/dictionaries/cities', { schema: citiesSchema });
  const selectedCity = cities.data?.data.find((c) => c.id === city);
  const [draftId, setDraftId] = useState(draft?.id || '');
  const [keepCover, setKeepCover] = useState(true);
  const [retainedMedia, setRetainedMedia] = useState(draft?.mediaUrls ?? []);
  const fileCache = useRef(new Map<File, string>());
  const form = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<string[]>([]);
  const [stepError, setStepError] = useState('');
  async function photo(file: File) {
    let url = fileCache.current.get(file);
    if (!url) {
      url = await upload(file, 'EVENT');
      fileCache.current.set(file, url);
    }
    return url;
  }
  function clearPlace() {
    searchVersion.current++;
    setPlace(null);
    setLocationId('');
  }
  async function submit(publish: boolean) {
    const f = new FormData(form.current!);
    const read = (key: string) => String(f.get(key) || '').trim();
    const start = instant(read('start')),
      end = instant(read('end'));
    if (Boolean(start) !== Boolean(end) || (start && end && start >= end))
      throw new ApiError(400, 'Вкажіть початок і завершення. Завершення має бути пізніше.');
    if (publish && (!start || !end)) throw new ApiError(400, 'Для публікації потрібні дата й час.');
    let venue = locationId;
    if (format === 'OFFLINE' && !venue) {
      if (!place) throw new ApiError(400, 'На кроці «Коли й де» підтвердьте адресу.');
      venue = (
        await api<Envelope<{ id: string }>>('/api/v1/geo/locations', 'POST', {
          name: read('placeName'),
          address: place.formattedAddress,
          cityId: city,
          exactCoordinates: place.coordinates,
          provider: place.provider,
          providerPlaceId: place.providerPlaceId
        })
      ).data.id;
      setLocationId(venue);
    }
    const cover = f.get('cover') as File;
    const extra = f
      .getAll('media')
      .filter((file): file is File => file instanceof File && file.size > 0);
    if (retainedMedia.length + extra.length > 5)
      throw new ApiError(400, 'Можна залишити до п’яти додаткових фото.');
    const payload = {
      title: read('title'),
      description: read('description'),
      categoryId: read('categoryId'),
      tags: read('tags')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      format,
      ...(format === 'OFFLINE' && venue === 'unchanged'
        ? {}
        : { primaryLocationId: format === 'OFFLINE' ? venue : null }),
      onlineUrl: format === 'ONLINE' ? read('onlineUrl') : null,
      firstStartsAt: start,
      firstEndsAt: end,
      timezone: zone,
      capacityLimit: read('capacity') ? Number(read('capacity')) : null,
      participationMode: read('participationMode'),
      ageRestriction: read('ageRestriction'),
      isFree: !read('price'),
      priceText: read('price') || null,
      itemsToBring: read('items') || null,
      coverUrl: cover?.size ? await photo(cover) : keepCover ? (draft?.coverUrl ?? null) : null,
      mediaUrls: [...retainedMedia, ...(await Promise.all(extra.map(photo)))]
    };
    const base = '/api/v1/events';
    const saved = await api<Envelope<{ id: string; slug: string }>>(
      draftId ? base + '/' + draftId : base,
      draftId ? 'PATCH' : 'POST',
      payload
    );
    const id = saved.data.id;
    setDraftId(id);
    if (published) {
      router.push(eventPath(saved.data.slug));
      return;
    }
    if (publish) {
      await api(base + '/' + id + '/publish', 'POST');
      router.push(eventPath(saved.data.slug));
    } else router.push('/account?tab=DRAFTS');
  }
  return (
    <form
      ref={form}
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 3) {
          setStepError('');
          if (step === 1 && format === 'OFFLINE' && !locationId && !place) {
            setStepError('Перевірте адресу місця зустрічі.');
            return;
          }
          if (step === 2) {
            const fields = new FormData(e.currentTarget);
            const read = (key: string) => String(fields.get(key) || '');
            setPreview([
              read('title'),
              read('description'),
              read('start')
                ? read('start').replace('T', ' ') +
                  ' — ' +
                  read('end').replace('T', ' ') +
                  ' (Київ)'
                : 'Дата ще не вказана',
              format === 'OFFLINE' ? place?.formattedAddress || address : 'Онлайн',
              read('participationMode') === 'REQUEST' ? 'За заявкою' : 'Вільний запис',
              read('capacity') ? read('capacity') + ' місць' : 'Без ліміту місць',
              read('price') || 'Безкоштовно'
            ]);
          }
          move(step + 1);
          return;
        }
        const button = (e.nativeEvent as SubmitEvent).submitter;
        void action.run(() => submit(button?.getAttribute('value') === 'publish'));
      }}
    >
      <ol className="flex flex-wrap gap-3 border-b border-rule pb-3">
        {sections.map((s, i) => (
          <li
            key={s}
            className={i === step ? 'font-semibold text-accent' : 'text-muted'}
            aria-current={i === step ? 'step' : undefined}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <fieldset
        hidden={step !== 0}
        className="form-stack"
        style={step !== 0 ? { display: 'none' } : undefined}
      >
        <EventDraftAssistant onSuggest={setSuggestion} />
        <label>
          Назва
          <Input name="title" {...field('title')} required minLength={5} maxLength={100} />
        </label>
        <DictionarySelect
          kind="categories"
          name="categoryId"
          value={field('categoryId').value}
          onChange={(value) => edit('categoryId', value)}
        />
        <label>
          Опис
          <textarea required name="description" {...field('description')} maxLength={3000} />
        </label>
        <label>
          Теги через кому
          <Input name="tags" defaultValue={draft?.tags?.join(', ')} />
        </label>
        {draft?.coverUrl && (
          <div className="flex flex-wrap items-center gap-3">
            <Image
              src={draft.coverUrl}
              alt="Поточна обкладинка"
              width={120}
              height={80}
              unoptimized
              className={`h-20 w-30 object-cover ${keepCover ? '' : 'opacity-50'}`}
            />
            <Button onClick={() => setKeepCover(!keepCover)}>
              {keepCover ? 'Прибрати обкладинку' : 'Залишити обкладинку'}
            </Button>
          </div>
        )}
        <EventPhotoInput name="cover" label="Обкладинка" />
        {draft?.mediaUrls.map((url, index) => (
          <div key={url} className="flex flex-wrap items-center gap-3">
            <Image
              src={url}
              alt={`Додаткове фото ${index + 1}`}
              width={120}
              height={80}
              unoptimized
              className={`h-20 w-30 object-cover ${retainedMedia.includes(url) ? '' : 'opacity-50'}`}
            />
            <Button
              onClick={() => setRetainedMedia((current) =>
                current.includes(url)
                  ? current.filter((item) => item !== url)
                  : draft.mediaUrls.filter((item) => item === url || current.includes(item))
              )}
            >
              {retainedMedia.includes(url) ? 'Прибрати фото' : 'Залишити фото'}
            </Button>
          </div>
        ))}
        <EventPhotoInput name="media" label="Додаткові фото · до 5" />
      </fieldset>
      <fieldset
        hidden={step !== 1}
        style={step !== 1 ? { display: 'none' } : undefined}
        className="form-stack"
      >
        <p className="text-muted">Час за Києвом. У чернетці дати можна залишити порожніми.</p>
        {suggestion?.hints.when && <p>Час з опису: {suggestion.hints.when}</p>}
        {suggestion?.hints.where && <p>Місце з опису: {suggestion.hints.where}</p>}
        <label>
          Початок
          <Input type="datetime-local" name="start" defaultValue={kyivTime(draft?.firstStartsAt)} />
        </label>
        <label>
          Завершення
          <Input type="datetime-local" name="end" defaultValue={kyivTime(draft?.firstEndsAt)} />
        </label>
        <label className="grid">
          Формат
          <Select disabled={restricted} {...field('format', 'OFFLINE')}>
            <option key="OFFLINE" value="OFFLINE">
              Наживо
            </option>
            <option key="ONLINE" value="ONLINE">
              Онлайн
            </option>
          </Select>
        </label>
        {format === 'ONLINE' ? (
          <label>
            Посилання на зустріч
            <Input
              name="onlineUrl"
              type="url"
              required={step === 1}
              defaultValue={draft?.onlineUrl || ''}
            />
            <small>Посилання буде доступне лише організатору та схваленим учасникам.</small>
          </label>
        ) : (
          <>
            <label className="grid">
              Місто
              <Select
                value={city}
                required={step === 1 && !locationId}
                onChange={(e) => {
                  setCity(e.target.value);
                  clearPlace();
                }}
              >
                <option key="placeholder" value="">
                  Оберіть місто
                </option>
                {cities.data?.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Назва місця
              <Input
                name="placeName"
                value={placeName}
                onChange={(e) => {
                  setPlaceName(e.target.value);
                  setLocationId('');
                }}
                required={step === 1 && !locationId}
                minLength={2}
              />
            </label>
            <label>
              Адреса
              <Input
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  clearPlace();
                }}
                required={step === 1 && !locationId}
              />
              <small>Точну адресу побачать лише організатор та схвалені учасники.</small>
            </label>
            <Button
              disabled={!city || address.length < 3 || search.pending}
              onClick={() =>
                search.run(async () => {
                  const version = ++searchVersion.current;
                  const result = await api<Envelope<Place>>('/api/v1/geo/geocode', 'POST', {
                    address,
                    city: cities.data?.data.find((c) => c.id === city)?.name,
                    countryCode: 'UA'
                  });
                  if (version === searchVersion.current) {
                    setPlace(result.data);
                    setLocationId('');
                  }
                })
              }
            >
              Перевірити адресу
            </Button>
            {selectedCity && (
              <VenuePicker
                key={city}
                city={selectedCity}
                address={place || locationId ? '' : address}
                choose={(v) => {
                  clearPlace();
                  setCity(v.cityId);
                  setLocationId(v.id);
                  setPlaceName(v.name);
                  setAddress(v.address);
                }}
                reverse={(p) => {
                  clearPlace();
                  setAddress(p.formattedAddress);
                  setPlace(p);
                }}
              />
            )}
            <p role="status">
              {search.error || place?.formattedAddress || (locationId ? 'Адресу збережено' : '')}
            </p>
          </>
        )}
      </fieldset>
      <fieldset
        hidden={step !== 2}
        style={step !== 2 ? { display: 'none' } : undefined}
        className="form-stack"
      >
        <label className="grid">
          Режим участі
          <Select name="participationMode" {...field('participationMode', 'FREE')}>
            <option key="FREE" value="FREE">
              Вільний запис
            </option>
            <option key="REQUEST" value="REQUEST">
              За заявкою
            </option>
          </Select>
        </label>
        <label>
          Кількість місць · необов’язково
          <Input
            name="capacity"
            type="number"
            min={Math.max(1, draft?.approvedParticipantCount ?? 0)}
            {...field('capacityLimit')}
          />
        </label>
        <label className="grid">
          Вік
          <Select name="ageRestriction" {...field('ageRestriction', 'ALL')}>
            <option key="ALL" value="ALL">
              Без обмежень
            </option>
            <option
              disabled={restricted && draft.ageRestriction === 'ALL'}
              key="SIXTEEN_PLUS"
              value="SIXTEEN_PLUS"
            >
              16+
            </option>
            {user?.canOrganizeAdult && (
              <option
                disabled={restricted && draft.ageRestriction !== 'EIGHTEEN_PLUS'}
                key="EIGHTEEN_PLUS"
                value="EIGHTEEN_PLUS"
              >
                18+
              </option>
            )}
          </Select>
        </label>
        <label>
          Вартість · порожньо для безкоштовної події
          <Input name="price" {...field('priceText')} maxLength={100} />
        </label>
        <label>
          Що взяти з собою
          <Input name="items" {...field('itemsToBring')} maxLength={500} />
        </label>
      </fieldset>
      {step === 3 && (
        <section className="section-rule form-stack">
          <FittedHeading as="h2" text={preview[0] || 'Перегляд події'} className="editorial-title text-3xl" />
          {preview.slice(1).map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </section>
      )}
      {(action.error || stepError) && <p role="alert">{action.error || stepError}</p>}
      {action.error && draftId && (
        <a className="text-link" href={'/events/new?draft=' + draftId}>
          Відкрити збережену чернетку
        </a>
      )}
      <div className="flex flex-wrap gap-2">
        {step > 0 && (
          <Button disabled={action.pending} onClick={() => move(step - 1)}>
            {uk.action.back}
          </Button>
        )}
        {step === 3 && !published && (
          <Button type="submit" value="draft" disabled={action.pending}>
            Зберегти чернетку
          </Button>
        )}
        <button className="primary-action" type="submit" value="publish" disabled={action.pending}>
          {step === 3 ? (published ? uk.action.saveChanges : 'Опублікувати') : uk.action.next}
        </button>
      </div>
    </form>
  );
}
function Create() {
  const params = useSearchParams();
  const id = params.get('edit') || params.get('draft');
  const { user } = useSession();
  const draft = useResource<Envelope<Draft>>(
    id && user?.canOrganize ? '/api/v1/events/' + encodeURIComponent(id) : null
  );
  if (!user?.canOrganize)
    return <p>Створення подій доступне користувачам від 16 років із підтвердженою поштою.</p>;
  if (id && !draft.data) return draft.error ? <p>{draft.error}</p> : null;
  if (
    draft.data &&
    draft.data.data.status !== 'DRAFT' &&
    (!['PUBLISHED', 'FULL'].includes(draft.data.data.status) ||
      draft.data.data.organizer?.id !== user.id)
  )
    return <p>Редагування недоступне.</p>;
  return <Editor draft={draft.data?.data} />;
}
export default function Page() {
  const params = useSearchParams();
  const edit = params.get('edit');
  const draft = params.get('draft');
  return (
    <Screen title={edit ? 'Редагувати подію' : 'Створити подію'}>
      <Gate
        next={
          edit ? '/events/new?edit=' + edit : draft ? '/events/new?draft=' + draft : '/events/new'
        }
      >
        <Create />
      </Gate>
    </Screen>
  );
}
