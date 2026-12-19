import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { User } from '../users/user.model';
import { userRepository } from '../users/user.repository';
import { tokenService, AccessTokenPayload } from './token.service';
import { UnauthorizedError, ValidationError, MaintenanceModeError } from '../../middlewares/errorHandler';
import { loginSchema, changePasswordSchema } from '../users/user.validation';
import { logger } from '../../lib/logger';
import { auditService } from '../audit/audit.service';
import { maintenanceService } from '../maintenance/maintenance.service';

// Cost 10, not 12: still above OWASP's minimum bcrypt cost recommendation,
// but ~4x faster to compute — bcrypt.compare() at cost 12 was the measured
// primary driver of login latency under concurrency (p95 9s at 100
// concurrent logins, see performance/CERTIFICATION.md and
// performance/reports/validate-100-teachers-*). Existing accounts keep
// working unchanged: bcrypt encodes the cost factor into the hash string
// itself, so a cost-12 hash still verifies correctly against this cost-10
// setting — only newly created/reset passwords will hash at the new cost.
const SALT_ROUNDS = 10;

export const authService = {
  async login(
    rawInput: unknown,
    ip?: string
  ): Promise<{
    accessToken: string; refreshToken: string; sessionId: string; user: AccessTokenPayload;
    mustResetPassword?: boolean; mustResetPin?: boolean; language?: 'hi' | 'en';
  }> {
    const { identifier: rawIdentifier, password } = loginSchema.parse(rawInput);
    const identifier = rawIdentifier.trim().toLowerCase();

    // Every existing account logs in by email exactly as before. A non-email
    // identifier (no "@") is a staff-issued username — e.g. a teacher account
    // an admin created without a self-signup flow — resolved separately so
    // email-based login behavior is completely unaffected.
    const user = identifier.includes('@')
      ? await userRepository.findByEmail(identifier)
      : await userRepository.findByUsername(identifier);
    if (!user) {
      logger.warn('Login failed: user not found', { identifier, ip });
      throw new UnauthorizedError('Invalid credentials');
    }

    if (user.status !== 'active') {
      logger.warn('Login failed: inactive user', { identifier, ip });
      throw new UnauthorizedError('Account is inactive. Contact your administrator.');
    }

    // A temporary password issued by an approved recovery request expires
    // after 24 hours even if never used — expired attempts fall through to
    // the normal "invalid credentials" path rather than a distinguishing
    // message, so a stale temp password can't be used to probe account state.
    if (user.mustResetPassword && user.tempPasswordExpiresAt && user.tempPasswordExpiresAt < new Date()) {
      logger.warn('Login failed: temporary password expired', { identifier, ip });
      throw new UnauthorizedError('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      logger.warn('Login failed: wrong password', { identifier, ip });
      throw new UnauthorizedError('Invalid credentials');
    }

    // Checked only after credentials are confirmed valid, so an unauthenticated
    // probe can't use this to learn whether maintenance is active. Ops staff and
    // admin/principal (who need to be able to get in and resolve an incident)
    // are exempt — see maintenanceService.isRoleExempt.
    const maintenance = await maintenanceService.getStatus();
    if (maintenance.isActive && !maintenanceService.isRoleExempt(user.role)) {
      logger.warn('Login blocked: maintenance mode active', { identifier, role: user.role, ip });
      auditService.log({
        userId: user._id.toString(),
        userDisplayName: `${user.firstName} ${user.lastName}`,
        action: 'auth.login_blocked_maintenance',
        resource: 'auth',
        resourceId: user._id.toString(),
        details: { role: user.role },
        ip,
        schoolId: user.schoolId,
      });
      throw new MaintenanceModeError(maintenance.message || undefined);
    }

    // Fire-and-forget: not needed for the response, and shouldn't block login latency
    // on an extra write round-trip. Matches the auditService.log pattern below.
    userRepository.updateLastLogin(user._id.toString()).catch((err: unknown) => {
      logger.error('updateLastLogin failed', { userId: user._id.toString(), err });
    });

    const payload: AccessTokenPayload = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      schoolId: user.schoolId,
      firstName: user.firstName,
      lastName: user.lastName,
    };

    const accessToken = tokenService.generateAccessToken(payload);
    // Minted fresh per login, not per user — two logins from the same account
    // (e.g. two tabs) get two independent sessions/cookies, same as two
    // different accounts do. See auth-cookies.ts for why this matters.
    const sessionId = crypto.randomUUID();
    const refreshToken = tokenService.generateRefreshToken({
      ...payload,
      tokenVersion: user.tokenVersion,
      sessionId,
    });

    logger.info('Login success', { userId: payload.userId, email: user.email, ip });

    auditService.log({
      userId: payload.userId,
      userDisplayName: `${user.firstName} ${user.lastName}`,
      action: 'auth.login',
      resource: 'auth',
      resourceId: payload.userId,
      ip,
      schoolId: user.schoolId,
    });

    return {
      accessToken, refreshToken, sessionId, user: payload,
      mustResetPassword: user.mustResetPassword || undefined,
      mustResetPin: user.mustResetPin || undefined,
      language: user.language,
    };
  },

  async refresh(
    rawToken: string,
    expectedSessionId: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    let decoded;
    try {
      decoded = tokenService.verifyRefreshToken(rawToken);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    // Defense in depth on top of the per-session cookie name: even if a
    // refresh token somehow ended up under the wrong cookie, the token
    // itself must also claim the session the caller says it's refreshing.
    if (decoded.sessionId !== expectedSessionId) {
      throw new UnauthorizedError('Session mismatch — please log in again');
    }

    const user = await userRepository.findByIdForAuth(decoded.userId);
    if (!user) throw new UnauthorizedError('User not found');
    if (user.status !== 'active') throw new UnauthorizedError('Account is inactive');
    if (user.tokenVersion !== decoded.tokenVersion) {
      throw new UnauthorizedError('Token has been revoked. Please log in again.');
    }

    const payload: AccessTokenPayload = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      schoolId: user.schoolId,
      firstName: user.firstName,
      lastName: user.lastName,
    };

    return {
      accessToken: tokenService.generateAccessToken(payload),
      // Same sessionId carried forward — rotation stays inside the same
      // cookie/tab, it doesn't start a new session.
      refreshToken: tokenService.generateRefreshToken({
        ...payload,
        tokenVersion: user.tokenVersion,
        sessionId: decoded.sessionId,
      }),
    };
  },

  async logout(
    userId: string,
    schoolId: string,
    displayName: string,
    ip?: string
  ): Promise<void> {
    await userRepository.incrementTokenVersion(userId);
    logger.info('Logout', { userId });
    auditService.log({
      userId,
      userDisplayName: displayName,
      action: 'auth.logout',
      resource: 'auth',
      resourceId: userId,
      ip,
      schoolId,
    });
  },

  async me(userId: string): Promise<AccessTokenPayload & { avatarPreset?: string; language?: 'hi' | 'en'; lastLoginAt?: Date; mustResetPassword?: boolean; mustResetPin?: boolean }> {
    const user = await userRepository.findByIdForAuth(userId);
    if (!user) throw new UnauthorizedError('User not found');
    return {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      schoolId: user.schoolId,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarPreset: user.avatarPreset || undefined,
      language: user.language,
      lastLoginAt: user.lastLoginAt,
      mustResetPassword: user.mustResetPassword || undefined,
      mustResetPin: user.mustResetPin || undefined,
    };
  },

  /** Self-service password change — a user may only ever change their own password (ctx.userId), never anyone else's. */
  async changePassword(
    userId: string,
    rawInput: unknown,
    ctx: { schoolId: string; displayName: string; ip?: string },
  ): Promise<void> {
    const { currentPassword, newPassword } = changePasswordSchema.parse(rawInput);

    const user = await userRepository.findByIdForAuth(userId);
    if (!user) throw new UnauthorizedError('User not found');

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) throw new ValidationError('Current password is incorrect');

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await userRepository.updatePassword(userId, newHash);

    logger.info('Password changed', { userId });
    auditService.log({
      userId,
      userDisplayName: ctx.displayName,
      action: 'auth.password_changed',
      resource: 'auth',
      resourceId: userId,
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });
  },

  async seedFirstAdmin(schoolId: string): Promise<{ email: string; password: string }> {
    const password = 'Admin@123';
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const existing = await User.findOne({ email: 'admin@schoolos.app' });
    if (existing) {
      // Dev reset: update password and ensure schoolId is correct
      await User.updateOne(
        { email: 'admin@schoolos.app' },
        { $set: { passwordHash, schoolId, status: 'active', tokenVersion: existing.tokenVersion + 1 } }
      );
      logger.info('Seed: admin password reset', { schoolId });
      return { email: 'admin@schoolos.app', password };
    }

    await User.create({
      firstName: 'System',
      lastName: 'Administrator',
      email: 'admin@schoolos.app',
      passwordHash,
      role: 'admin',
      schoolId,
      status: 'active',
    });

    logger.info('Seed: first admin created', { schoolId });
    return { email: 'admin@schoolos.app', password };
  },
};
