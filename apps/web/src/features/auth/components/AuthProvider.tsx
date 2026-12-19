import { useState, useEffect, useCallback, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import * as Sentry from '@sentry/react';
import { startRegistration, startAuthentication, browserSupportsWebAuthn, platformAuthenticatorIsAvailable } from '@simplewebauthn/browser';
import { authApi } from '../api/auth.api';
import { recoveryApi } from '../api/recovery.api';
import { webauthnApi } from '../api/webauthn.api';
import { resetAuthRefreshState, scheduleProactiveRefresh } from '@/services/api';
import { queryClient } from '@/lib/queryClient';
import { AuthContext } from '../context/AuthContext';
import type { AuthUser } from '@schoolos/types';

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasskeyAvailable, setIsPasskeyAvailable] = useState(false);
  const navigate = useNavigate();

  // Tag error reports with the internal user ID only — never name, email or role —
  // so an issue can be traced back to a user in our own database.
  useEffect(() => {
    Sentry.setUser(user ? { id: user.userId } : null);
  }, [user]);

  useEffect(() => {
    if (!browserSupportsWebAuthn()) return;
    platformAuthenticatorIsAvailable()
      .then(setIsPasskeyAvailable)
      .catch(() => setIsPasskeyAvailable(false));
  }, []);

  // Validate existing session on mount. Session lives in sessionStorage so each
  // browser tab has its own isolated token — on shared front-office computers,
  // logging in on one tab must not silently swap the session of another tab
  // that's already open.
  useEffect(() => {
    const token = sessionStorage.getItem('accessToken');
    if (!token) {
      setIsLoading(false);
      return;
    }

    scheduleProactiveRefresh(token);

    authApi
      .me()
      .then((data) => setUser(data))
      .catch((err) => {
        // Only a definitive auth rejection drops the session. A network blip or
        // cold-start timeout on load must not silently sign the user out (a
        // 401 is already retried via the refresh interceptor before it gets here).
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 401 || status === 403) {
          sessionStorage.removeItem('accessToken');
          sessionStorage.removeItem('sessionId');
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = useCallback(async (identifier: string, password: string): Promise<AuthUser> => {
    const data = await authApi.login({ identifier, password });
    queryClient.clear();
    sessionStorage.setItem('accessToken', data.accessToken);
    sessionStorage.setItem('sessionId', data.sessionId);
    scheduleProactiveRefresh(data.accessToken);
    const mergedUser: AuthUser = {
      ...data.user,
      mustResetPassword: data.mustResetPassword ?? data.user.mustResetPassword,
      mustResetPin: data.mustResetPin ?? data.user.mustResetPin,
      language: data.language ?? data.user.language,
    };
    setUser(mergedUser);
    return mergedUser;
  }, []);

  const refreshUser = useCallback(async (): Promise<void> => {
    try {
      const data = await authApi.me();
      setUser(data);
    } catch {}
  }, []);

  const loginWithPin = useCallback(async (deviceId: string, pin: string): Promise<AuthUser> => {
    const tokens = await recoveryApi.loginWithPin({ deviceId, pin });
    queryClient.clear();
    sessionStorage.setItem('accessToken', tokens.accessToken);
    sessionStorage.setItem('sessionId', tokens.sessionId);
    scheduleProactiveRefresh(tokens.accessToken);
    const data = await authApi.me();
    setUser(data);
    return data;
  }, []);

  const setupPin = useCallback(async (pin: string, deviceLabel?: string): Promise<{ deviceId: string }> => {
    return recoveryApi.setupPin({ pin, deviceLabel });
  }, []);

  const loginWithPasskey = useCallback(async (): Promise<AuthUser> => {
    const options = await webauthnApi.getLoginOptions();
    // startAuthentication throws the raw browser/DOMException message (e.g.
    // "The operation either timed out or was not allowed. See: https://
    // www.w3.org/TR/webauthn-2/...") on cancel, timeout, or no matching
    // credential on this device. That's not something to surface to a user —
    // normalize it to one friendly message here so callers' catch blocks
    // never have to see the raw text.
    let response;
    try {
      response = await startAuthentication({ optionsJSON: options });
    } catch {
      throw new Error('Fingerprint / Face ID sign-in was cancelled or is not set up on this device.');
    }
    const tokens = await webauthnApi.verifyLogin(response, options.challenge);
    queryClient.clear();
    sessionStorage.setItem('accessToken', tokens.accessToken);
    sessionStorage.setItem('sessionId', tokens.sessionId);
    scheduleProactiveRefresh(tokens.accessToken);
    const data = await authApi.me();
    setUser(data);
    return data;
  }, []);

  const registerPasskey = useCallback(async (deviceLabel?: string): Promise<void> => {
    const options = await webauthnApi.getRegistrationOptions();
    // Same rationale as loginWithPasskey above — normalize the raw browser
    // WebAuthn error instead of letting it reach the UI verbatim.
    let response;
    try {
      response = await startRegistration({ optionsJSON: options });
    } catch {
      throw new Error('Fingerprint / Face ID setup was cancelled or is not supported on this device.');
    }
    await webauthnApi.verifyRegistration(response, deviceLabel);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const token = sessionStorage.getItem('accessToken');
    sessionStorage.removeItem('accessToken');
    sessionStorage.removeItem('sessionId');
    resetAuthRefreshState();
    queryClient.clear();
    setUser(null);
    navigate('/login', { replace: true });
    if (token) {
      void authApi.logout(token).catch(() => {});
    }
  }, [navigate]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        login,
        logout,
        refreshUser,
        loginWithPin,
        setupPin,
        isPasskeyAvailable,
        loginWithPasskey,
        registerPasskey,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
