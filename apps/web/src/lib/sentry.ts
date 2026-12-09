import * as Sentry from '@sentry/react';

// Off unless VITE_SENTRY_DSN is set at build time. No session replay and no
// default PII, because screens show student and parent data.
const dsn = import.meta.env.VITE_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    beforeSend(event) {
      // Query strings can carry tokens or search terms.
      if (event.request?.url) event.request.url = event.request.url.split('?')[0];
      return event;
    },
    beforeBreadcrumb(breadcrumb) {
      // Console output can include API payloads; URLs lose their query strings.
      if (breadcrumb.category === 'console') return null;
      for (const key of ['url', 'from', 'to']) {
        const value = breadcrumb.data?.[key];
        if (typeof value === 'string') breadcrumb.data![key] = value.split('?')[0];
      }
      return breadcrumb;
    },
  });
}
