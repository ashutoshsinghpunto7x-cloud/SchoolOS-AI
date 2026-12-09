import * as Sentry from '@sentry/node';
import { env } from './config/env';

// Student and parent data must not leave the server: no default PII, and request
// bodies, cookies, headers and query strings are stripped from every event.
if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.query_string;
        event.request.url = event.request.url?.split('?')[0];
      }
      return event;
    },
  });
}
