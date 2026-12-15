/** Window event the (button-less) FeedbackWidget listens for to open its dialog. */
export const OPEN_FEEDBACK_EVENT = 'schoolos:open-feedback';

/** Open the Send-feedback dialog from anywhere (e.g. the header profile menu). */
export function openFeedback() {
  window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));
}
