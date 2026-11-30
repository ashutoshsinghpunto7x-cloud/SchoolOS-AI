import { Router, Request, Response, NextFunction } from 'express';
import { staffChatService, CHAT_ROLES } from './staff-chat.service';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';

const router = Router();
router.use(authenticate, authorize(...CHAT_ROLES));

const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);
const wrap = (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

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

export default router;
