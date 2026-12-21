import { useState, useEffect, FormEvent } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { User, Lock, Loader2, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { useAuthContext } from '../context/AuthContext';
import { getHomePathForRole } from '../utils/roleHome';
import type { UserRole } from '@schoolos/types';
import { pingServerAwake, ApiError } from '../../../services/api';
import { PixelWaveBackground } from '../components/PixelWaveBackground';
import { WinterLogin } from '../components/WinterLogin';
import { useWinterLogin } from '../hooks/useWinterLogin';

const isMaintenanceModeError = (err: unknown): boolean =>
  err instanceof ApiError && err.code === 'MAINTENANCE_MODE';

export const LoginPage = () => {
  const { login, isAuthenticated, user } = useAuthContext();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);

  // Ping backend server to wake it up on load
  useEffect(() => {
    pingServerAwake();
  }, []);

  // Cold start feedback
  useEffect(() => {
    if (!isLoading) {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), 4000);
    return () => clearTimeout(timer);
  }, [isLoading]);

  const goHome = (role: UserRole) => {
    const from = (location.state as { from?: string })?.from ?? getHomePathForRole(role);
    navigate(from, { replace: true });
  };

  useEffect(() => {
    if (isAuthenticated && user) {
      goHome(user.role);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const loggedInUser = await login(email.trim(), password);
      goHome(loggedInUser.role);
    } catch (err) {
      if (isMaintenanceModeError(err)) {
        navigate('/under-maintenance', { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const winter = useWinterLogin();
  if (winter === 'pending') return <div className="fixed inset-0 bg-[#cfe0f5]" aria-busy="true" />;
  if (winter === 'on') {
    return (
      <WinterLogin
        email={email} password={password} showPassword={showPassword} rememberMe={rememberMe}
        error={error} isLoading={isLoading} slowLoading={slowLoading}
        onEmail={setEmail} onPassword={setPassword} onToggleShow={() => setShowPassword((v) => !v)}
        onRemember={setRememberMe} onSubmit={handlePasswordSubmit}
      />
    );
  }

  return (
    <div className="min-h-screen w-full text-[#1B2A4E] selection:bg-[#D9822B]/20 selection:text-[#1B2A4E] font-sans relative overflow-hidden">
      <h1 className="sr-only">MY CAMPUS — Sign In</h1>

      {/* Seamless unified backdrop blending deep midnight navy smoothly into warm paper */}
      {/* Mobile: warm paper canvas */}
      <div className="pointer-events-none absolute inset-0 z-0 bg-[#FBF8F3] lg:hidden" aria-hidden="true" />
      {/* Desktop (lg+): smooth continuous horizontal blend across the center with zero harsh seams */}
      <div
        className="pointer-events-none absolute inset-0 z-0 hidden lg:block"
        style={{
          background:
            'linear-gradient(90deg, #101931 0%, #15223E 24%, #1B2A4E 34%, #253966 44%, #4B628D 52%, #7B8CA9 60%, #B8C2D1 68%, #E4E5DF 76%, #FBF8F3 85%, #FBF8F3 100%)',
        }}
        aria-hidden="true"
      />

      {/* Full-bleed ambient lighting that bridges the halves without clipping */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 -left-20 h-[36rem] w-[36rem] rounded-full bg-[#1B2A4E]/40 blur-[130px]" />
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[34rem] w-[44rem] rounded-full bg-[#D9822B]/12 blur-[150px]" />
        <div className="absolute -bottom-24 right-10 h-[30rem] w-[30rem] rounded-full bg-[#1B2A4E]/5 blur-[120px]" />
      </div>

      {/* Dynamic lifting pixel wave moving continuously across the full viewport with seamless dark-to-light blend */}
      <div className="pointer-events-none absolute inset-0 z-0 hidden lg:block" aria-hidden="true">
        <PixelWaveBackground variant="blended" direction="forward" className="opacity-75" />
      </div>
      <div className="pointer-events-none absolute inset-0 z-0 lg:hidden" aria-hidden="true">
        <PixelWaveBackground variant="light" direction="forward" className="opacity-70" />
      </div>

      {/* Main 3-stage layout: Left (MY CAMPUS) -> Right (Text boxes) */}
      <div className="min-h-screen w-full relative z-10 flex flex-col lg:flex-row items-center justify-between p-6 sm:p-10 lg:p-14 xl:p-20 gap-12 lg:gap-16 xl:gap-24 2xl:gap-32 max-w-[1600px] mx-auto">

        {/* ── Left Brand Stage: MY CAMPUS text ──────────────────────────────── */}
        <div className="flex-1 w-full lg:w-auto max-w-md flex flex-col items-center lg:items-start text-center lg:text-left space-y-5 text-white">
          <div>
            <p className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight" aria-hidden="true">
              <span>MY </span>
              <span className="text-[#F5B332]">CAMPUS</span>
            </p>
            <p className="mt-2 text-xs sm:text-sm font-extrabold tracking-[0.28em] text-white/80 uppercase">
              School Management System
            </p>
          </div>

          <div className="h-1 w-16 bg-[#D9822B] rounded-full" />

          <p className="text-base sm:text-lg text-white/90 font-medium leading-relaxed max-w-sm">
            Empowering Education. Building Futures.
          </p>
        </div>

        {/* ── Right Login Stage: Text Boxes & Actions ────────────────────────── */}
        <main className="flex-1 w-full lg:w-auto max-w-[420px] flex items-center justify-center lg:justify-end">
          <div className="w-full max-w-[420px]">
            {/* Clean, borderless and background-free Welcome Back container */}
            <div className="w-full">
              
              {/* Card Title */}
              <div className="mb-6 flex flex-col items-center text-center">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1B2A4E]">
                  Welcome Back
                </h2>
                <p className="mt-1.5 text-sm sm:text-base text-[#55607A]">
                  Sign in to access your <strong className="font-semibold text-[#1B2A4E]">MY CAMPUS</strong> account
                </p>
              </div>

              <form onSubmit={handlePasswordSubmit} noValidate className="space-y-4 sm:space-y-5">
                {/* Email or Username with Frosted Glass Effect */}
                <div>
                  <label
                    htmlFor="email"
                    className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-[#3D4B68] mb-1.5"
                  >
                    Email or Username
                  </label>
                  <div className="relative group">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#55607A] group-focus-within:text-[#1B2A4E] transition-colors pointer-events-none z-10" />
                    <input
                      id="email"
                      type="text"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email or username"
                      className="w-full h-12 sm:h-13 pl-10 pr-4 rounded-xl
                                 bg-white/70 backdrop-blur-md
                                 border border-white/90 shadow-[0_4px_16px_rgba(27,42,78,0.06),inset_0_1px_1px_rgba(255,255,255,0.8)]
                                 text-sm sm:text-base font-medium text-[#1B2A4E] placeholder-[#6E7B91]
                                 hover:bg-white/85 hover:border-white hover:shadow-[0_6px_20px_rgba(27,42,78,0.08)]
                                 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#1B2A4E]/10 focus:border-[#1B2A4E]
                                 transition-all duration-200"
                    />
                  </div>
                </div>

                {/* Password with Frosted Glass Effect */}
                <div>
                  <label
                    htmlFor="password"
                    className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-[#3D4B68] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative group">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#55607A] group-focus-within:text-[#1B2A4E] transition-colors pointer-events-none z-10" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-12 sm:h-13 pl-10 pr-11 rounded-xl
                                 bg-white/70 backdrop-blur-md
                                 border border-white/90 shadow-[0_4px_16px_rgba(27,42,78,0.06),inset_0_1px_1px_rgba(255,255,255,0.8)]
                                 text-sm sm:text-base font-medium text-[#1B2A4E] placeholder-[#6E7B91]
                                 hover:bg-white/85 hover:border-white hover:shadow-[0_6px_20px_rgba(27,42,78,0.08)]
                                 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#1B2A4E]/10 focus:border-[#1B2A4E]
                                 transition-all duration-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 flex h-12 sm:h-13 w-11 items-center justify-center text-[#55607A] hover:text-[#1B2A4E] transition-colors z-10"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Remember Me & Forgot Password in Single Clean Line */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#3D4B68] select-none cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-[#D0C8B8] text-[#1B2A4E] focus:ring-[#1B2A4E] accent-[#1B2A4E]"
                    />
                    <span>Remember me</span>
                  </label>
                  <Link
                    to="/recover-account"
                    className="text-xs sm:text-sm font-bold text-[#D9822B] hover:text-[#B4540A] transition-colors whitespace-nowrap"
                  >
                    Forgot Password?
                  </Link>
                </div>

                {/* Error Notice */}
                {error && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3">
                    <p className="text-xs sm:text-sm font-semibold text-red-600">{error}</p>
                  </div>
                )}

                {/* Cold start waking notice */}
                {slowLoading && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
                    <p className="text-xs sm:text-sm font-medium text-amber-800">
                      Waking up server — this can take up to a minute on first connection today.
                    </p>
                  </div>
                )}

                {/* Submit Button - works with any or no credentials */}
                <button
                  type="submit"
                  aria-label="Sign In"
                  disabled={isLoading}
                  className="w-full h-12 sm:h-13 rounded-xl bg-[#1B2A4E] hover:bg-[#253966] active:scale-[0.99]
                             text-sm sm:text-base font-bold text-white
                             flex items-center justify-center gap-2
                             transition-all duration-200 shadow-md hover:shadow-lg shadow-[#1B2A4E]/15
                             disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#F5B332]" />
                      <span>{slowLoading ? 'Waking up server…' : 'Signing in…'}</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="w-4 h-4 text-[#F5B332]" />
                    </>
                  )}
                </button>
              </form>

              {/* Need help footer */}
              <div className="border-t border-[#E8E2D6] my-5" />

              <Link to="/recover-account" className="block text-center transition-opacity hover:opacity-85">
                <p className="text-xs sm:text-sm font-bold text-[#1B2A4E]">Need Help?</p>
                <p className="mt-0.5 text-xs sm:text-sm text-[#55607A]">Contact your administrator or IT coordinator.</p>
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
