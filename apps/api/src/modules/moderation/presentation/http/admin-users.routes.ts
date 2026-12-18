import { Router } from 'express';
import type { AdminUsersController } from './admin-users.controller.js';
import { changeBirthDateSchema, moderationIdParams } from './admin-users.schema.js';
import { validate } from '../../../../middlewares/index.js';

export function createAdminUsersRouter(controller: AdminUsersController): Router {
  const router = Router();
  router.patch(
    '/users/:id/birth-date',
    validate({ params: moderationIdParams, body: changeBirthDateSchema }),
    controller.changeBirthDate
  );

  return router;
}
