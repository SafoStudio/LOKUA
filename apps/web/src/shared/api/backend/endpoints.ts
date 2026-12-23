export const endpoints = {
  userBlocks: {
    usersMeBlocks: '/api/v1/users/me/blocks',
    usersMeBlocksByUserId: '/api/v1/users/me/blocks/{userId}'
  },
  onboarding: {
    onboardingState: '/api/v1/onboarding/state',
    onboardingDateOfBirth: '/api/v1/onboarding/date-of-birth',
    onboardingProfile: '/api/v1/onboarding/profile',
    onboardingCity: '/api/v1/onboarding/city',
    onboardingInterests: '/api/v1/onboarding/interests',
    onboardingOptional: '/api/v1/onboarding/optional',
    onboardingComplete: '/api/v1/onboarding/complete'
  },
  notifications: {
    notifications: '/api/v1/notifications',
    notificationsPreferences: '/api/v1/notifications/preferences',
    notificationsByIdRead: '/api/v1/notifications/{id}/read'
  },
  auth: {
    authRegistrationEmail: '/api/v1/auth/registration/email',
    authRegister: '/api/v1/auth/register',
    authLogin: '/api/v1/auth/login',
    authRefresh: '/api/v1/auth/refresh',
    authLogout: '/api/v1/auth/logout',
    authLogoutAll: '/api/v1/auth/logout-all',
    authMe: '/api/v1/auth/me',
    authVerifyEmail: '/api/v1/auth/verify-email',
    authVerifyEmailResend: '/api/v1/auth/verify-email/resend',
    authPasswordResetRequest: '/api/v1/auth/password-reset/request',
    authPasswordReset: '/api/v1/auth/password-reset',
    authChangePassword: '/api/v1/auth/change-password',
    authGoogle: '/api/v1/auth/google',
    authGoogleCallback: '/api/v1/auth/google/callback',
    authPasskeySignupOptions: '/api/v1/auth/passkey/signup/options',
    authPasskeySignupVerify: '/api/v1/auth/passkey/signup/verify',
    authPasskeyRegistrationEmailCode: '/api/v1/auth/passkey/registration/email-code',
    authPasskeyRegistrationOptions: '/api/v1/auth/passkey/registration/options',
    authPasskeyRegistrationVerify: '/api/v1/auth/passkey/registration/verify',
    authPasskeyLoginOptions: '/api/v1/auth/passkey/login/options',
    authPasskeyLoginVerify: '/api/v1/auth/passkey/login/verify'
  },
  moderation: {
    reports: '/api/v1/reports',
    adminReports: '/api/v1/admin/reports',
    adminReportsById: '/api/v1/admin/reports/{id}',
    adminReportsByIdTakeover: '/api/v1/admin/reports/{id}/takeover',
    adminContentByTypeByIdVisibility: '/api/v1/admin/content/{type}/{id}/visibility',
    adminUsersByIdStatus: '/api/v1/admin/users/{id}/status'
  },
  media: {
    mediaImages: '/api/v1/media/images',
    mediaImagesByToken: '/api/v1/media/images/{token}',
    usersMePhotos: '/api/v1/users/me/photos'
  },
  assistant: {
    assistantEventDraft: '/api/v1/assistant/event-draft'
  },
  adminStatistics: {
    adminStatistics: '/api/v1/admin/statistics'
  },
  adminDictionaries: {
    dictionariesCities: '/api/v1/dictionaries/cities',
    dictionariesCategories: '/api/v1/dictionaries/categories',
    dictionariesInterests: '/api/v1/dictionaries/interests',
    adminCategories: '/api/v1/admin/categories',
    adminCategoriesById: '/api/v1/admin/categories/{id}',
    adminInterests: '/api/v1/admin/interests',
    adminInterestsById: '/api/v1/admin/interests/{id}'
  },
  health: {
    health: '/health',
    ready: '/ready'
  },
  diagnostics: {
    browser: '/api/v1/diagnostics/browser'
  },
  events: {
    events: '/api/v1/events',
    eventsMe: '/api/v1/events/me',
    eventsById: '/api/v1/events/{id}',
    eventsByIdPublish: '/api/v1/events/{id}/publish',
    eventsByIdCancel: '/api/v1/events/{id}/cancel',
    eventsByIdDuplicate: '/api/v1/events/{id}/duplicate',
    eventsMap: '/api/v1/events/map',
    eventsByIdComments: '/api/v1/events/{id}/comments',
    eventsByIdCommentsByCommentId: '/api/v1/events/{id}/comments/{commentId}',
    eventsByIdParticipations: '/api/v1/events/{id}/participations',
    eventsByIdParticipationsMe: '/api/v1/events/{id}/participations/me',
    eventsByIdApplications: '/api/v1/events/{id}/applications',
    eventsByIdApplicationsByParticipationIdApprove:
      '/api/v1/events/{id}/applications/{participationId}/approve',
    eventsByIdApplicationsByParticipationIdReject:
      '/api/v1/events/{id}/applications/{participationId}/reject',
    eventsByIdParticipants: '/api/v1/events/{id}/participants',
    eventsByIdParticipantsByParticipationId: '/api/v1/events/{id}/participants/{participationId}'
  },
  adminUsers: {
    adminUsersByIdBirthDate: '/api/v1/admin/users/{id}/birth-date'
  },
  eventReviews: {
    eventsByIdReviews: '/api/v1/events/{id}/reviews',
    eventsByIdReviewsByReviewIdReply: '/api/v1/events/{id}/reviews/{reviewId}/reply',
    eventsByIdReviewsByReviewIdPin: '/api/v1/events/{id}/reviews/{reviewId}/pin',
    eventsByIdReviewsByReviewId: '/api/v1/events/{id}/reviews/{reviewId}',
    usersById: '/api/v1/users/{id}',
    usersByIdReviews: '/api/v1/users/{id}/reviews',
    usersByIdEvents: '/api/v1/users/{id}/events'
  },
  geolocation: {
    geoLocations: '/api/v1/geo/locations',
    geoLocationsSuggestions: '/api/v1/geo/locations/suggestions',
    geoLocationsNearby: '/api/v1/geo/locations/nearby',
    geoLocationsBbox: '/api/v1/geo/locations/bbox',
    geoLocationsById: '/api/v1/geo/locations/{id}',
    geoGeocode: '/api/v1/geo/geocode',
    geoReverseGeocode: '/api/v1/geo/reverse-geocode'
  },
  accountDeletion: {
    authAccount: '/api/v1/auth/account',
    authAccountDeletionCode: '/api/v1/auth/account/deletion-code',
    authAccountRestore: '/api/v1/auth/account/restore'
  },
  accountSettings: {
    authChangeEmail: '/api/v1/auth/change-email',
    authChangeEmailConfirm: '/api/v1/auth/change-email/confirm',
    usersMeProfile: '/api/v1/users/me/profile'
  }
} as const;
