'use client';
import { useState } from 'react';
import {
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON
} from '@simplewebauthn/browser';
import { api, useAction } from '@/shared/api/member';
import { Button, Input } from '@/shared/ui/controls';
import { endpoints } from '@/shared/api/backend/endpoints';
export function EnrollPasskey() {
  const action = useAction();
  const [stage, setStage] = useState<'idle' | 'code' | 'done'>('idle');
  return (
    <section className="section-rule form-stack">
      <h2 className="editorial-title text-3xl">Ключ доступу</h2>
      {stage === 'done' ? (
        <p role="status">Ключ додано. Наступного разу оберіть «Увійти з ключем доступу».</p>
      ) : stage === 'idle' ? (
        <Button
          disabled={action.pending}
          onClick={() =>
            action.run(async () => {
              await api(endpoints.auth.authPasskeyRegistrationEmailCode, 'POST');
              setStage('code');
            })
          }
        >
          Додати ключ доступу
        </Button>
      ) : (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get('code')).trim();
            void action.run(async () => {
              const { options } = await api<{ options: PublicKeyCredentialCreationOptionsJSON }>(
                endpoints.auth.authPasskeyRegistrationOptions,
                'POST',
                { proof: { method: 'email', code } },
                false
              );
              const response = await startRegistration({ optionsJSON: options });
              await api(
                endpoints.auth.authPasskeyRegistrationVerify,
                'POST',
                { challenge: options.challenge, response },
                false
              );
              setStage('done');
            });
          }}
        >
          <label>
            Код із листа
            <Input name="code" autoComplete="one-time-code" required />
          </label>
          <Button type="submit" disabled={action.pending}>
            Створити ключ на пристрої
          </Button>
        </form>
      )}
      {action.error && <p role="alert">{action.error}</p>}
    </section>
  );
}
