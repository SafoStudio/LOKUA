import { z } from 'zod';

export const memberSessionSchema = z.object({
  user: z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    onboardingCompleted: z.boolean(),
    role: z.enum(['USER', 'MODERATOR', 'ADMIN']),
    canOrganize: z.boolean(),
    canOrganizeAdult: z.boolean()
  })
});

export type Member = z.infer<typeof memberSessionSchema>['user'];
