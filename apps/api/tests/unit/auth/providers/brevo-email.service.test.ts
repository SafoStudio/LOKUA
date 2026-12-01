import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendMailMock = vi.fn();

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(() => ({ sendMail: sendMailMock }))
  }
}));

describe('BrevoEmailService', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    sendMailMock.mockResolvedValue(undefined);
  });

  it.each([undefined, 1025])('configures transport security for local port %s', async (port) => {
    const { default: nodemailer } = await import('nodemailer');
    const { env } = await import('../../../../src/config/env.js');
    const { BrevoEmailService } =
      await import('../../../../src/modules/auth/infrastructure/providers/brevo-email.service.js');
    const original = env.LOCAL_SMTP_PORT;
    try {
      env.LOCAL_SMTP_PORT = port;
      new BrevoEmailService();
      expect(nodemailer.createTransport).toHaveBeenCalledWith(
        expect.objectContaining({
          host: port ? '127.0.0.1' : 'smtp-relay.brevo.com',
          port: port ?? 587,
          secure: false,
          requireTLS: !port,
          auth: port ? undefined : { user: env.BREVO_SMTP_USER, pass: env.BREVO_SMTP_KEY }
        })
      );
    } finally {
      env.LOCAL_SMTP_PORT = original;
    }
  });

  it('sends verification email with expected fields', async () => {
    const { BrevoEmailService } =
      await import('../../../../src/modules/auth/infrastructure/index.js');
    const service = new BrevoEmailService();

    await service.sendVerificationEmail({
      to: 'user@example.com',
      name: 'User',
      token: 'abc123'
    });

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mail = sendMailMock.mock.calls[0][0];
    expect(mail.to).toBe('user@example.com');
    expect(mail.subject).toBe('Підтвердьте електронну пошту');
    expect(mail.html).toContain('abc123');
    expect(mail.html).toContain('User');
    expect(mail.html).toContain('/api/v1/auth/verify-email?token=');
  });

  it('escapes HTML in user name for verification email', async () => {
    const { BrevoEmailService } =
      await import('../../../../src/modules/auth/infrastructure/index.js');
    const service = new BrevoEmailService();

    await service.sendVerificationEmail({
      to: 'user@example.com',
      name: '<script>alert(1)</script>',
      token: 'abc123'
    });

    const mail = sendMailMock.mock.calls[0][0];
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('sends password reset email with CLIENT_URL link', async () => {
    const { BrevoEmailService } =
      await import('../../../../src/modules/auth/infrastructure/index.js');
    const service = new BrevoEmailService();

    await service.sendPasswordResetEmail({
      to: 'user@example.com',
      name: 'User',
      token: 'reset-token-abc'
    });

    const mail = sendMailMock.mock.calls[0][0];
    expect(mail.to).toBe('user@example.com');
    expect(mail.subject).toBe('Скиньте пароль');
    expect(mail.html).toContain('reset-token-abc');
    expect(mail.html).toContain('/reset-password?token=');
    expect(mail.html).toContain('1 годину');
  });
});
