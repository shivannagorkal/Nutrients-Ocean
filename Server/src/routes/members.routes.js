import { Router } from 'express';
import { MembersController } from '../controllers/members.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { createMemberSchema, updateMemberSchema } from '../validations/settings.validation.js';

const router = Router();

router.use(authenticate);

router.get('/', MembersController.listMembers);
router.post('/', validate(createMemberSchema), MembersController.createMember);
router.put('/:id', validate(updateMemberSchema), MembersController.updateMember);

export default router;
