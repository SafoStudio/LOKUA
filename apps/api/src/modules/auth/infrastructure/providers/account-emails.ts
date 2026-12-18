import type { BrevoEmailService } from '../index.js';

export function createAccountEmails(
  emailService: Pick<BrevoEmailService, 'sendNotificationEmail'>,
  clientUrl: string
) {
  return {
    sendSignup: async (to: string, token: string, next?: string) => {
      const url = new URL('/register', clientUrl);
      if (next) url.searchParams.set('next', next);
      url.hash = new URLSearchParams({ email: to, verificationToken: token }).toString();
      await emailService.sendNotificationEmail({
        to,
        title: 'Підтвердіть реєстрацію LOKUA',
        message: `Продовжіть реєстрацію протягом 15 хвилин: ${url}`
      });
    },
    sendEnrollmentCode: (to: string, code: string) =>
      emailService.sendNotificationEmail({
        to,
        title: 'Підтвердження додавання ключа доступу LOKUA',
        message: `Код підтвердження: ${code}. Він дійсний 10 хвилин.`
      }),
    sendDeletionCode: (to: string, code: string) =>
      emailService.sendNotificationEmail({
        to,
        title: 'Підтвердження видалення акаунта LOKUA',
        message: `Код підтвердження видалення: ${code}. Він дійсний 10 хвилин.`
      }),
    sendEmailChange: async (to: string, token: string) => {
      const url = new URL('/account/confirm-email', clientUrl);
      url.hash = new URLSearchParams({ token }).toString();
      await emailService.sendNotificationEmail({
        to,
        title: 'Підтвердження нової email-адреси',
        message: `Підтвердьте нову email-адресу протягом години: ${url}`
      });
    },
    sendEmailChanged: (to: string) =>
      emailService.sendNotificationEmail({
        to,
        title: 'Вашу email-адресу змінено',
        message:
          'Email-адресу вашого акаунта LOKUA змінено. Якщо це були не ви, зверніться до підтримки.'
      })
  };
}
