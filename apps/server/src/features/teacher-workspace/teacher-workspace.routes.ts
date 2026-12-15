import { Router } from 'express';
import { teacherWorkspaceController } from './teacher-workspace.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { imageUploadMiddleware } from '../../lib/image-upload';

const router = Router();

router.use(authenticate);
router.use(authorize('teacher'));

router.get('/me', teacherWorkspaceController.getMe);
// Edit Profile: the photo is the only self-editable field; everything else
// goes to the principal as a change request.
router.post('/me/photo', imageUploadMiddleware, teacherWorkspaceController.uploadMyPhoto);
router.delete('/me/photo', teacherWorkspaceController.removeMyPhoto);
router.post('/me/profile-change-request', teacherWorkspaceController.requestProfileChange);

export default router;
