import './instrument'; // must stay first: Sentry has to load before express
import express, { Application } from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { connectDatabase } from './config/database';
import { logger } from './lib/logger';
import { requestContextMiddleware } from './middlewares/requestContext';
import { requestLogger } from './middlewares/requestLogger';
import { metricsMiddleware, startMetricsSnapshotJob } from './middlewares/metrics';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { apiLimiter } from './middlewares/rateLimiter';
import router from './routes';

const app: Application = express();

// Vercel (and other reverse proxies) set X-Forwarded-For; trust one proxy hop so
// express-rate-limit and req.ip work correctly.
app.set('trust proxy', 1);

// On serverless platforms (e.g. Vercel) this module is imported directly as the
// request handler and server.ts's start() — which normally calls this — never runs.
connectDatabase().catch((error) => {
  logger.error('MongoDB connection failed', { error: String(error), message: (error as Error).message });
});

startMetricsSnapshotJob();

// ── Security ──────────────────────────────────────────────────────────────────
// FRONTEND_URL may be a comma-separated list (e.g. the old Vercel URL + a custom
// domain during a DNS/SSL cutover) rather than a single origin — trim each entry
// so accidental whitespace around commas doesn't cause a silent mismatch against
// the browser's Origin header. These combine with a fixed baseline of known
// frontend origins so a misconfigured env var can't lock out production traffic.
const baselineOrigins = [
  'https://fnicschool.com',
  'https://www.fnicschool.com',
  'https://fnic.vercel.app',
  'https://mycampus-self.vercel.app',
];
const envOrigins = env.FRONTEND_URL.split(',').map((origin) => origin.trim()).filter(Boolean);
const allowedOrigins = Array.from(new Set([...baselineOrigins, ...envOrigins]));
// Vite may fall back to another port (5174, 5175, ...) if 5173 is already taken
// by another running dev server — allow any localhost port rather than a fixed one.
// Dev-only: a browser only ever sends an Origin of "localhost" from an actual
// localhost page, so this is low risk in prod too, but there's no reason to
// widen the trust boundary there at all.
const isLocalhostOrigin = (origin: string): boolean =>
  env.NODE_ENV !== 'production' && /^https?:\/\/localhost:\d+$/.test(origin);

// ── Keep-Alive Health Check ───────────────────────────────────────────────────
// Dedicated endpoint for uptime pingers (e.g. UptimeRobot) so Render's free
// tier doesn't spin the instance down after 15 min of inactivity. Deliberately
// placed before helmet/rate-limiting/DB checks: it must always answer fast and
// with 200, so a slow DB or a burst of API traffic never makes the pinger
// think the service is down.
app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok', uptime: Math.floor(process.uptime()) });
});

app.use(helmet());
app.use(compression());
app.use(
  cors({
    // Passing a function (rather than an array or a raw string) guarantees the
    // response ever carries a single, exact-match Access-Control-Allow-Origin
    // value — never a joined list, which is what triggers "multiple values ...
    // only one is allowed" in the browser.
    origin: (origin, callback) => {
      // No Origin header = same-origin, server-to-server, or a non-browser
      // client (curl, health checks) — nothing to restrict.
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin) || isLocalhostOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Session-Id'],
  })
);

// ── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({
  limit: '10mb',
  // Payment and WhatsApp webhooks are signed over the exact bytes sent, so keep them.
  verify: (req, _res, buf) => {
    if (req.url?.startsWith('/api/v1/payment-webhooks/') || req.url?.startsWith('/api/v1/communication/webhook')) (req as typeof req & { rawBody?: Buffer }).rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// ── Request Context & Logging ─────────────────────────────────────────────────
app.use(requestContextMiddleware);
app.use(requestLogger);
app.use(metricsMiddleware);

// ── Rate Limiting ─────────────────────────────────────────────────────────────
app.use('/api/', apiLimiter);

// ── Pre-generated Voice Presets (public static audio for n8n / Vapi calls) ──
app.use('/voices', express.static(path.resolve(__dirname, '../public/voices')));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/v1', router);

// ── 404 Handler ───────────────────────────────────────────────────────────────
app.use(notFoundHandler);

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use(errorHandler);

export default app;
