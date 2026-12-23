import { api, useAction } from '@/shared/api/member';
import { uk } from '@/shared/i18n/uk';
import { Button } from '@/shared/ui/controls';
import type { Review } from '../api/review';

export function ReviewForm({
  eventId,
  review,
  saved,
  cancel
}: {
  eventId: string;
  review?: Review;
  saved: () => void;
  cancel?: () => void;
}) {
  const action = useAction();
  return (
    <form
      className="form-stack max-w-xl py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const base = '/api/v1/events/' + eventId + '/reviews';
        void action.run(async () => {
          await api(review ? base + '/' + review.id : base, review ? 'PATCH' : 'POST', {
            rating: Number(data.get('rating')),
            text: String(data.get('text')).trim() || null
          });
          saved();
        });
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">Ваша оцінка</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input
                type="radio"
                name="rating"
                value={n}
                required
                defaultChecked={n === review?.rating}
                className="peer sr-only"
                aria-label={n + ' з 5'}
              />
              <span className="inline-grid min-h-11 min-w-11 place-items-center border border-rule peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                {n} ★
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Відгук (необов’язково)
        <textarea name="text" maxLength={1000} defaultValue={review?.text ?? ''} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={action.pending}>
          {review ? uk.action.save : 'Залишити відгук'}
        </Button>
        {cancel && <Button onClick={cancel}>{uk.action.cancel}</Button>}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </form>
  );
}
