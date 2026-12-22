'use client';
import { useState } from 'react';
import { useSession } from './session';
import { api, useAction } from '@/shared/api/member';
import { Button } from '@/shared/ui/controls';
import { Select } from '@/shared/ui/select';
import { Disclosure } from '@/shared/ui/disclosure';
import { endpoints } from '@/shared/api/backend/endpoints';

export const reportReasons: Record<string, string> = {
  SPAM: 'Спам',
  ABUSE: 'Образи',
  UNSAFE_OR_ILLEGAL_EVENT: 'Небезпечна або незаконна подія',
  FAKE_PROFILE: 'Фейковий профіль',
  INAPPROPRIATE_CONTENT: 'Неприйнятний вміст',
  OTHER: 'Інше'
};
export function ReportContent({
  type,
  id
}: {
  type: 'EVENT' | 'COMMENT' | 'REVIEW' | 'PROFILE';
  id: string;
}) {
  const { user } = useSession();
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const action = useAction();
  if (user?.role !== 'USER' || !user.onboardingCompleted || !user.emailVerified) return null;
  if (sent) return <p role="status">Скаргу передано модератору.</p>;
  return (
    <Disclosure className="text-sm" triggerClassName="py-2 text-muted" title="Поскаржитися">
      <form
        className="form-stack max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get('text')).trim();
          void action.run(async () => {
            await api(endpoints.moderation.reports, 'POST', {
              objectType: type,
              objectId: id,
              reason,
              ...(text ? { text } : {})
            });
            setSent(true);
          });
        }}
      >
        <Select
          aria-label="Причина"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        >
          <option value="">Оберіть причину</option>
          {Object.entries(reportReasons).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </Select>
        <label>
          Пояснення{reason === 'OTHER' ? '' : ' (необов’язково)'}
          <textarea name="text" maxLength={500} required={reason === 'OTHER'} />
        </label>
        <Button type="submit" disabled={action.pending}>
          Надіслати скаргу
        </Button>
        {action.error && <p role="alert">{action.error}</p>}
      </form>
    </Disclosure>
  );
}
