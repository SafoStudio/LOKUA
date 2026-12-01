import type { DataSource } from 'typeorm';
import { PasswordManagementService } from './application/services/password-management.service.js';
import { TypeOrmPasswordManagementStore } from './infrastructure/persistence/adapters/password-management.store.js';
import { createAccountEmails } from './infrastructure/providers/account-emails.js';
import { TypeOrmUnitOfWork } from '../../common/index.js';
import type { AuthUserProvider, AccessService, UserProfileProvider } from '../users/index.js';
import {
  RegisterWithPasswordUseCase,
  LoginWithPasswordUseCase,
  LoginWithGoogleUseCase,
  RefreshTokensUseCase,
  IssueAuthTokensUseCase,
  StartPasskeySignupUseCase,
  CompletePasskeySignupUseCase,
  StartPasskeyRegistrationUseCase,
  CompletePasskeyRegistrationUseCase,
  StartPasskeyLoginUseCase,
  CompletePasskeyLoginUseCase,
  RequestPasswordResetUseCase,
  LogoutUseCase,
  LogoutAllUseCase,
  GetAuthUserProfileUseCase
} from './application/index.js';
import {
  PasswordCredentialRepositoryAdapter,
  GoogleCredentialRepositoryAdapter,
  PasskeyCredentialRepositoryAdapter,
  PasskeyChallengeRepositoryAdapter,
  BcryptPasswordHasher,
  JwtTokenService,
  JwtAccountRecoveryLinkProvider,
  GoogleOAuthProviderAdapter,
  SimpleWebAuthnVerificationProvider,
  PasswordCredentialEntity,
  GoogleCredentialEntity,
  PasskeyCredentialEntity,
  PasskeyChallengeEntity,
  TypeOrmRegistrationTransaction,
  TypeOrmGoogleLoginTransaction,
  TypeOrmPasskeySignupTransaction,
  BrevoEmailService,
  RefreshSessionEntity,
  RefreshSessionRepositoryAdapter,
  SecurityEventEntity,
  SecurityEventRepositoryAdapter
} from './infrastructure/index.js';

import { createAuthController } from './presentation/http/auth.controller.js';
import { createAuthMiddleware } from './presentation/http/auth.middleware.js';
import { createRequireRole } from './presentation/http/require-role.middleware.js';
import { createAuthRouter } from './presentation/http/auth.routes.js';
import { ChangeEmailUseCase } from './application/use-cases/change-email.use-case.js';
import { JwtEmailChangeTokens } from './infrastructure/crypto/email-change-tokens.js';
import { TypeOrmEmailChangeStore } from './infrastructure/persistence/adapters/email-change.store.js';
import { createEmailChangeRouter } from './presentation/http/email-change.routes.js';
import { createSharedAuthRateLimit } from './infrastructure/persistence/adapters/auth-rate-limit.js';
import { AccountEmailCodeUseCase } from './application/use-cases/account-email-code.use-case.js';
import { createReauthentication } from './presentation/http/reauthentication.js';
import { createAccountProofHandlers } from './presentation/http/account-proof.middleware.js';
import { createAccountDeletionRouter } from './presentation/http/account-deletion.routes.js';
import type { AccountDeletion } from './presentation/http/account-deletion.routes.js';
import { parseTtlToMs } from './application/use-cases/parse-ttl.js';
import { env } from '../../config/env.js';
import { startAuthCleanupWorker } from './infrastructure/auth-cleanup.worker.js';
import { AuthCleanupStore } from './infrastructure/persistence/adapters/auth-cleanup.store.js';
import { RequestSignupEmailUseCase } from './application/use-cases/request-signup-email.use-case.js';
import { AuthEmailStore } from './infrastructure/auth-email.store.js';
import { AuthEmailCipher } from './infrastructure/crypto/auth-email-cipher.js';
import { startBatchWorker } from '../../common/start-batch-worker.js';

interface CreateAuthModuleDependencies {
  dataSource: DataSource;
  users: AuthUserProvider;
  access: AccessService;
  profiles: UserProfileProvider;
}

export function createAuthModule({
  dataSource,
  users,
  access,
  profiles
}: CreateAuthModuleDependencies) {
  const roleMiddleware = createRequireRole();
  const cleanup = new AuthCleanupStore(dataSource);
  const recoveryLinks = new JwtAccountRecoveryLinkProvider(env.JWT_REFRESH_SECRET, env.CLIENT_URL);

  const passwordCredentials = new PasswordCredentialRepositoryAdapter(
    dataSource.getRepository(PasswordCredentialEntity)
  );

  const googleCredentials = new GoogleCredentialRepositoryAdapter(
    dataSource.getRepository(GoogleCredentialEntity)
  );

  const passkeyCredentials = new PasskeyCredentialRepositoryAdapter(
    dataSource.getRepository(PasskeyCredentialEntity)
  );

  const passkeyChallenges = new PasskeyChallengeRepositoryAdapter(
    dataSource.getRepository(PasskeyChallengeEntity)
  );

  const refreshSessions = new RefreshSessionRepositoryAdapter(
    dataSource.getRepository(RefreshSessionEntity)
  );

  const securityEvents = new SecurityEventRepositoryAdapter(
    dataSource.getRepository(SecurityEventEntity)
  );

  const registrationTransaction = new TypeOrmRegistrationTransaction(dataSource, users);
  const googleLoginTransaction = new TypeOrmGoogleLoginTransaction(dataSource, users);
  const passkeySignupTransaction = new TypeOrmPasskeySignupTransaction(dataSource, users);

  const passwordHasher = new BcryptPasswordHasher();
  const tokenService = new JwtTokenService();
  const emailService = new BrevoEmailService();
  const accountEmails = createAccountEmails(emailService, env.CLIENT_URL);
  const authEmails = new AuthEmailStore(
    dataSource,
    new AuthEmailCipher(env.JWT_REFRESH_SECRET),
    accountEmails.sendSignup,
    emailService.sendPasswordResetEmail.bind(emailService)
  );
  const passwords = new PasswordManagementService(
    new TypeOrmUnitOfWork(dataSource),
    new TypeOrmPasswordManagementStore(),
    passwordHasher,
    users
  );

  const googleOAuth = new GoogleOAuthProviderAdapter();
  const passkeyProvider = new SimpleWebAuthnVerificationProvider({
    rpId: env.WEBAUTHN_RP_ID,
    rpName: env.WEBAUTHN_RP_NAME,
    origin: env.WEBAUTHN_ORIGIN
  });

  const refreshTtlMs = parseTtlToMs(env.JWT_REFRESH_TTL);
  const issueTokens = new IssueAuthTokensUseCase(tokenService, refreshSessions, refreshTtlMs);

  const register = new RegisterWithPasswordUseCase(
    passkeyChallenges,
    passwordHasher,
    registrationTransaction,
    securityEvents
  );

  const login = new LoginWithPasswordUseCase(
    users,
    passwordHasher,
    passwordCredentials,
    securityEvents
  );

  const loginGoogle = new LoginWithGoogleUseCase(
    users,
    googleOAuth,
    googleCredentials,
    googleLoginTransaction,
    securityEvents
  );

  const refresh = new RefreshTokensUseCase(
    users,
    tokenService,
    refreshSessions,
    securityEvents,
    refreshTtlMs
  );

  const requestPasswordReset = new RequestPasswordResetUseCase(authEmails);

  const resetPassword = { execute: passwords.resetPassword.bind(passwords) };
  const changePassword = { execute: passwords.changePassword.bind(passwords) };

  const logout = new LogoutUseCase(refreshSessions, securityEvents);
  const logoutAll = new LogoutAllUseCase(refreshSessions, securityEvents);

  const startPasskeySignup = new StartPasskeySignupUseCase(
    users,
    passkeyChallenges,
    passkeyProvider
  );

  const completePasskeySignup = new CompletePasskeySignupUseCase(
    passkeyChallenges,
    passkeyProvider,
    passkeySignupTransaction,
    issueTokens,
    securityEvents
  );

  const startPasskeyRegistration = new StartPasskeyRegistrationUseCase(
    users,
    passkeyCredentials,
    passkeyChallenges,
    passkeyProvider
  );

  const completePasskeyRegistration = new CompletePasskeyRegistrationUseCase(
    users,
    passkeyChallenges,
    passkeyCredentials,
    passkeyProvider
  );

  const startPasskeyLogin = new StartPasskeyLoginUseCase(passkeyChallenges, passkeyProvider);

  const completePasskeyLogin = new CompletePasskeyLoginUseCase(
    users,
    passkeyChallenges,
    passkeyCredentials,
    passkeyProvider,
    issueTokens,
    securityEvents
  );

  const getAuthUserProfile = new GetAuthUserProfileUseCase(profiles);

  const controller = createAuthController({
    requestSignupEmail: new RequestSignupEmailUseCase(authEmails),
    register,
    login,
    loginGoogle,
    refresh,
    issueTokens,
    googleOAuth,
    requestPasswordReset,
    resetPassword,
    changePassword,
    logout,
    logoutAll,
    startPasskeySignup,
    completePasskeySignup,
    startPasskeyRegistration,
    completePasskeyRegistration,
    startPasskeyLogin,
    completePasskeyLogin,
    getMyProfile: getAuthUserProfile
  });

  const middleware = createAuthMiddleware({
    tokenService,
    users,
    access
  });

  const rateLimit = createSharedAuthRateLimit(dataSource);
  const reauthenticate = createReauthentication(login, completePasskeyLogin);
  const enrollment = new AccountEmailCodeUseCase(
    passkeyChallenges,
    'ENROLLMENT_EMAIL',
    accountEmails.sendEnrollmentCode
  );
  const enrollmentHandlers = createAccountProofHandlers(enrollment, reauthenticate);
  const deletion = new AccountEmailCodeUseCase(
    passkeyChallenges,
    'DELETION_EMAIL',
    accountEmails.sendDeletionCode
  );
  const deletionProof = createAccountProofHandlers(deletion, reauthenticate);
  const router = createAuthRouter(
    controller,
    {
      ...middleware,
      authorizePasskeyEnrollment: enrollmentHandlers.authorize,
      requestPasskeyEnrollmentCode: enrollmentHandlers.requestCode
    },
    rateLimit
  );
  const changeEmail = new ChangeEmailUseCase(
    new TypeOrmEmailChangeStore(dataSource),
    new JwtEmailChangeTokens(env.JWT_REFRESH_SECRET),
    accountEmails.sendEmailChange,
    accountEmails.sendEmailChanged
  );
  router.use(
    createEmailChangeRouter(
      middleware.requireAuth,
      changeEmail,
      login,
      completePasskeyLogin,
      rateLimit('change-email', 5, 15 * 60_000, (req) => req.user?.id ?? 'unknown')
    )
  );

  return {
    createAccountDeletionRouter: (accounts: AccountDeletion) =>
      createAccountDeletionRouter(middleware.requireAuth, accounts, recoveryLinks, {
        ...deletionProof,
        limitCode: rateLimit('deletion-code', 3, 15 * 60_000, (req) => req.user?.id ?? 'unknown'),
        limitProof: rateLimit('deletion-proof', 5, 15 * 60_000, (req) => req.user?.id ?? 'unknown'),
        limitRestore: rateLimit('account-restore', 20, 15 * 60_000)
      }),
    createAccountRecoveryLink: recoveryLinks.createLink.bind(recoveryLinks),
    sendNotificationEmail: emailService.sendNotificationEmail.bind(emailService),
    rateLimit,
    startCleanupWorker: () => startAuthCleanupWorker(passkeyChallenges, cleanup),
    startEmailDeliveryWorker: () =>
      startBatchWorker(() => authEmails.processDelivery(), 5000, 'Auth email delivery failed'),
    router,
    access,
    requireAuth: middleware.requireAuth,
    optionalAuth: middleware.optionalAuth,
    requireRole: roleMiddleware.requireRole
  };
}

export type AuthModule = ReturnType<typeof createAuthModule>;
