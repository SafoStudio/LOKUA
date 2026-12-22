'use client';
import { useState } from 'react';
import { api, useAction } from '@/shared/api/member';
import { Input, Button } from '@/shared/ui/controls';
import { Select } from '@/shared/ui/select';
export function AdminAccount({ userId }: { userId?: string }) {
  const [operation, setOperation] = useState('birth-date');
  const [notice, setNotice] = useState('');
  const action = useAction();
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const id = encodeURIComponent(String(f.get('id')).trim());
        const reason = String(f.get('reason')).trim();
        setNotice('');
        void action.run(async () => {
          const base = '/api/v1/admin/users/' + id;
          if (operation === 'birth-date')
            await api(base + '/birth-date', 'PATCH', { birthDate: f.get('birthDate'), reason });
          else
            await api(base + '/status', 'PATCH', {
              status: operation,
              reason,
              ...(operation === 'BLOCKED_TEMPORARY'
                ? { blockedUntil: new Date(String(f.get('until'))).toISOString() }
                : {})
            });
          setNotice('Зміни збережено.');
        });
      }}
    >
      <label>
        ID користувача
        <Input
          name="id"
          defaultValue={userId}
          readOnly={!!userId}
          required
          maxLength={36}
          minLength={36}
        />
      </label>
      <label className="grid">
        Дія
        <Select
          value={operation}
          onChange={(e) => {
            setOperation(e.target.value);
            setNotice('');
          }}
        >
          <option key="birth-date" value="birth-date">
            Виправити дату народження
          </option>
          <option key="BLOCKED_TEMPORARY" value="BLOCKED_TEMPORARY">
            Тимчасово заблокувати
          </option>
          <option key="BLOCKED_PERMANENT" value="BLOCKED_PERMANENT">
            Заблокувати безстроково
          </option>
          <option key="ACTIVE" value="ACTIVE">
            Розблокувати
          </option>
        </Select>
      </label>
      {operation === 'birth-date' && (
        <label>
          Нова дата народження
          <Input type="date" name="birthDate" required />
        </label>
      )}
      {operation === 'BLOCKED_TEMPORARY' && (
        <label>
          Заблокувати до · місцевий час
          <Input type="datetime-local" name="until" required />
        </label>
      )}
      <label>
        Причина зміни
        <textarea required name="reason" maxLength={500} />
      </label>
      <Button type="submit" disabled={action.pending}>
        Підтвердити зміну
      </Button>
      <p role="status">{action.error || notice}</p>
    </form>
  );
}
