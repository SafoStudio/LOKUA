import { useState } from 'react';
import { endpoints } from '@/shared/api/backend/endpoints';
import { api, ApiError, useAction, type Envelope } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';

export type EventSuggestion = {
  fields: {
    title: string | null;
    description: string | null;
    categoryId: string | null;
    format: 'ONLINE' | 'OFFLINE' | null;
    capacityLimit: number | null;
    participationMode: string | null;
    ageRestriction: string | null;
    isFree: boolean | null;
    priceText: string | null;
    itemsToBring: string | null;
  };
  hints: { when: string | null; where: string | null };
};

export function EventDraftAssistant({
  onSuggest
}: {
  onSuggest: (value: EventSuggestion) => void;
}) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const action = useAction();
  async function generate() {
    setStatus('');
    let suggestion: EventSuggestion;
    try {
      const response = await api<Envelope<EventSuggestion>>(
        endpoints.assistant.assistantEventDraft,
        'POST',
        { text: text.trim() }
      );
      suggestion = response.data;
    } catch (error) {
      if (error instanceof ApiError && [404, 502, 503, 504].includes(error.status))
        throw new ApiError(
          error.status,
          'Помічник організатора зараз недоступний. Спробуйте пізніше або заповніть форму самостійно.'
        );
      throw error;
    }
    onSuggest(suggestion);
    setStatus(
      Object.values(suggestion.fields).some((value) => value !== null) ||
        suggestion.hints.when ||
        suggestion.hints.where
        ? 'Перевірте запропоновані дані в полях форми.'
        : 'Бракує деталей. Додайте до опису тему, формат або інші умови події.'
    );
  }
  return (
    <section
      className="accent-panel grid gap-3"
      aria-labelledby="assistant-title"
    >
      <h2 id="assistant-title" className="editorial-title text-2xl">
        Помічник організатора
      </h2>
      <label>
        Опишіть вашу подію
        <textarea
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          readOnly={action.pending}
          placeholder="Наприклад, у суботу проводимо у Львові майстер-клас з акварелі для 12 учасників."
        />
      </label>
      <Button
        className="justify-self-start"
        disabled={action.pending || !text.trim()}
        onClick={() => action.run(generate)}
      >
        {action.pending ? 'Готуємо пропозиції…' : 'Заповнити вільні поля'}
      </Button>
      {action.error && <p role="alert">{action.error}</p>}
      <p role="status" className="text-sm text-muted empty:hidden">
        {status}
      </p>
    </section>
  );
}
