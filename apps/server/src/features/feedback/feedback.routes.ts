import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { permit } from '../../middlewares/permit';
import { PERMISSIONS } from '../../lib/permissions';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess, sendCreated } from '../../lib/response';
import { AnnouncementSeenModel } from './announcementSeen.model';
import { feedbackService, createFeedbackSchema, listFeedbackSchema, updateFeedbackSchema, replyFeedbackSchema } from './feedback.service';

// Any signed-in school user can send feedback.
export const feedbackRouter = Router();
feedbackRouter.use(authenticate);
feedbackRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createFeedbackSchema.parse(req.body);
    await feedbackService.create(input, buildAuthContext(req.user!));
    sendCreated(res, { ok: true }, 'Thanks — your feedback has been sent');
  } catch (err) { next(err); }
});

feedbackRouter.get('/mine', async (req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, await feedbackService.listMine(buildAuthContext(req.user!)));
  } catch (err) { next(err); }
});

// "What's new" popup: has this user already seen a release announcement?
feedbackRouter.get('/announcements/:releaseId/seen', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const found = await AnnouncementSeenModel.exists({ userId: String(req.user!.userId), releaseId: req.params.releaseId });
    sendSuccess(res, { seen: !!found });
  } catch (err) { next(err); }
});

feedbackRouter.post('/announcements/:releaseId/seen', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await AnnouncementSeenModel.updateOne(
      { userId: String(req.user!.userId), releaseId: req.params.releaseId },
      { $setOnInsert: { userId: String(req.user!.userId), releaseId: req.params.releaseId } },
      { upsert: true },
    );
    sendSuccess(res, { seen: true });
  } catch (err) { next(err); }
});

// Ops Centre triage screen (SchoolOS staff only).
export const opsFeedbackRouter = Router();
opsFeedbackRouter.use(authenticate);
opsFeedbackRouter.use(permit(PERMISSIONS.OPS_VIEW));
opsFeedbackRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await feedbackService.list(listFeedbackSchema.parse(req.query));
    res.json({
      success: true,
      data: result.data,
      newCount: result.newCount,
      meta: { page: result.page, limit: result.limit, total: result.total },
    });
  } catch (err) { next(err); }
});
opsFeedbackRouter.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, await feedbackService.update(req.params.id, updateFeedbackSchema.parse(req.body)), 'Updated');
  } catch (err) { next(err); }
});
opsFeedbackRouter.post('/:id/reply', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = replyFeedbackSchema.parse(req.body);
    sendSuccess(res, await feedbackService.reply(req.params.id, input, buildAuthContext(req.user!)), 'Reply sent to the user');
  } catch (err) { next(err); }
});
