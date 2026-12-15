import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { staffChatService, CHAT_ROLES, CHAT_MEDIA_MAX_BYTES } from './staff-chat.service';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { ValidationError } from '../../middlewares/errorHandler';

const router = Router();
router.use(authenticate, authorize(...CHAT_ROLES));

const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);
const wrap = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

// Executables / scripts are refused; everything else people normally share on WhatsApp is fine.
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|apk|dll|html?|svg)$/i;
const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CHAT_MEDIA_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (BLOCKED_EXT.test(file.originalname) || /svg|html|javascript/i.test(file.mimetype)) {
      cb(new ValidationError('This file type cannot be sent in chat'));
      return;
    }
    cb(null, true);
  },
}).single('file');
const withUpload = (req: Request, res: Response, next: NextFunction) => mediaUpload(req, res, (err: unknown) => {
  if (err instanceof multer.MulterError) {
    next(new ValidationError(err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 25 MB)' : err.message));
    return;
  }
  next(err as Error | undefined);
});

router.get('/rooms', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.listRooms(ctxOf(req)));
}));
router.get('/unread', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.unread(ctxOf(req)));
}));
router.get('/rooms/:roomKey/messages', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.listMessages(req.params.roomKey, { before: req.query.before as string | undefined }, ctxOf(req)));
}));
router.post('/rooms/:roomKey/messages', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.sendMessage(req.params.roomKey, req.body, ctxOf(req)));
}));
router.get('/rooms/:roomKey/members', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.listMembers(req.params.roomKey, ctxOf(req)));
}));
// Groups: only the principal (GROUP_ADMIN_ROLES) — enforced again in the service.
router.post('/groups', authorize('principal', 'incharge', 'admin'), wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.createGroup(req.body, ctxOf(req)), 'Group created');
}));
router.patch('/rooms/:roomKey/group', authorize('principal', 'incharge', 'admin'), wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.updateGroup(req.params.roomKey, req.body, ctxOf(req)), 'Group updated');
}));
router.delete('/rooms/:roomKey/group', authorize('principal', 'incharge', 'admin'), wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.deleteGroup(req.params.roomKey, ctxOf(req)), 'Group deleted');
}));
// High-priority messages waiting for my acknowledgement — polled by the popup gate.
router.get('/urgent/pending', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.pendingUrgent(ctxOf(req)));
}));

router.post('/messages/:messageId/acknowledge', wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.acknowledgeMessage(req.params.messageId, ctxOf(req)));
}));
router.post('/rooms/:roomKey/media', withUpload, wrap(async (req, res) => {
  sendSuccess(res, await staffChatService.sendMedia(req.params.roomKey, req.body, req.file, ctxOf(req)));
}));
router.get('/rooms/:roomKey/media/:fileId', wrap(async (req, res) => {
  const file = await staffChatService.getMedia(req.params.roomKey, req.params.fileId, ctxOf(req));
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Length', String(file.buffer.length));
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(file.buffer);
}));

export default router;
