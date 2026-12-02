'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { theme, inputStyle, goldButtonStyle } from '@/lib/theme';
import { resolveSafeNext } from '@/lib/safeNext';
import {
  ALREADY_REGISTERED_MESSAGE,
  callbackErrorMessage,
  isExistingUserSignup,
  classifySignInError,
  isRateLimitError,
  RATE_LIMIT_MESSAGE,
  SIGN_IN_ERROR_MESSAGES,
} from '@/lib/authErrors';
import EmailInput from '@/components/EmailInput';
import StrongPasswordSuggest from '@/components/StrongPasswordSuggest';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

// יעד קישור האישור במייל אחרי הרשמה. בלי query string משלנו במכוון: Supabase
// בודק את emailRedirectTo מול רשימת ה-Redirect URLs המורשים (ראו README), ו-
// /auth/callback ממילא ממשיך ל-/dashboard/today כברירת מחדל.
function signupRedirectUrl(): string {
  return `${window.location.origin}/auth/callback`;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get('next');
  const linkError = callbackErrorMessage(searchParams.get('error'));

  // מחושב רק בזמן לחיצה (בדפדפן) - lib/safeNext.ts צריך את ה-origin האמיתי
  function safeNext(): string {
    return resolveSafeNext(rawNext, window.location.origin);
  }

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(linkError ?? '');
  const [confirmMessage, setConfirmMessage] = useState('');
  // מתמלא כשההתחברות נכשלה כי המייל עוד לא אושר - מציג כפתור "שליחה חוזרת"
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [resending, setResending] = useState(false);
  // הרשמה עם מייל שכבר רשום - מציג קישורים להתחברות/איפוס סיסמה ליד השגיאה
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  function switchMode(newMode: 'login' | 'signup') {
    setMode(newMode);
    setError('');
    setConfirmMessage('');
    setUnconfirmedEmail('');
    setAlreadyRegistered(false);
  }

  async function handleResendConfirmation() {
    if (!unconfirmedEmail) return;
    setResending(true);
    setError('');
    const supabase = createClient();
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: unconfirmedEmail,
      options: { emailRedirectTo: signupRedirectUrl() },
    });
    setResending(false);

    if (resendError) {
      console.error('resend confirmation failed', resendError);
      setError(isRateLimitError(resendError) ? RATE_LIMIT_MESSAGE : 'שליחת מייל האישור נכשלה, נסי שוב בעוד רגע');
      return;
    }

    setUnconfirmedEmail('');
    setConfirmMessage('שלחנו שוב את מייל האישור. בדקי את תיבת הדואר (וגם את תיקיית הספאם).');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setConfirmMessage('');
    setUnconfirmedEmail('');
    setAlreadyRegistered(false);
    setLoading(true);

    const supabase = createClient();

    if (mode === 'login') {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      setLoading(false);

      if (signInError) {
        const kind = classifySignInError(signInError);
        if (kind === 'generic') console.error('signInWithPassword failed', signInError);
        if (kind === 'email_not_confirmed') setUnconfirmedEmail(email);
        setError(SIGN_IN_ERROR_MESSAGES[kind]);
        return;
      }

      router.push(safeNext());
      router.refresh();
      return;
    }

    // הרשמה - שם העסק נשמר ב-user metadata, וטריגר ב-DB (handle_new_photographer,
    // ראו supabase/schema.sql) יוצר ממנו את שורת ה-photographers אוטומטית.
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { business_name: businessName || 'ללא שם' },
        // בלי זה Supabase שולח את הקישור ל-Site URL, ולא ל-/auth/callback שמחליף את הקוד ל-session
        emailRedirectTo: signupRedirectUrl(),
      },
    });
    setLoading(false);

    if (signUpError) {
      if (signUpError.code === 'user_already_exists' || signUpError.message === 'User already registered') {
        setError(ALREADY_REGISTERED_MESSAGE);
        setAlreadyRegistered(true);
      } else if (isRateLimitError(signUpError)) {
        setError(RATE_LIMIT_MESSAGE);
      } else {
        console.error('signUp failed', signUpError);
        setError('שגיאה בהרשמה');
      }
      return;
    }

    if (data.session) {
      // אימות מייל כבוי בפרויקט - יש session מיד
      router.push(safeNext());
      router.refresh();
      return;
    }

    // מייל שכבר רשום - Supabase מחזיר user עם identities ריק במקום שגיאה
    // (ראו isExistingUserSignup ב-lib/authErrors.ts)
    if (isExistingUserSignup(data.user, false)) {
      setError(ALREADY_REGISTERED_MESSAGE);
      setAlreadyRegistered(true);
      return;
    }

    // אימות מייל דלוק (ברירת המחדל ב-Supabase) - צריך לאשר לפני שיש session
    setConfirmMessage('נרשמת בהצלחה! בדקי את תיבת המייל שלך ולחצי על קישור האישור כדי להתחבר.');
  }

  return (
    <div style={{ minHeight: '100vh', background: theme.bg, color: theme.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ maxWidth: 360, width: '100%', direction: 'rtl', textAlign: 'center', padding: '2rem' }}>
        <h1 style={{ fontSize: 22, marginBottom: '2rem', color: theme.gold }}>✨ אזור צלמים</h1>

        <div
          style={{
            display: 'flex', marginBottom: '1.5rem', border: `1px solid ${theme.border}`,
            borderRadius: 8, overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => switchMode('login')}
            style={{
              flex: 1, padding: '0.6rem', cursor: 'pointer', border: 'none',
              background: mode === 'login' ? theme.gold : 'transparent',
              color: mode === 'login' ? theme.goldText : theme.text,
              fontWeight: mode === 'login' ? 'bold' : 'normal',
            }}
          >
            התחברות
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            style={{
              flex: 1, padding: '0.6rem', cursor: 'pointer', border: 'none',
              background: mode === 'signup' ? theme.gold : 'transparent',
              color: mode === 'signup' ? theme.goldText : theme.text,
              fontWeight: mode === 'signup' ? 'bold' : 'normal',
            }}
          >
            הרשמה
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {mode === 'signup' && (
            <input
              type="text"
              placeholder="שם העסק"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              style={inputStyle}
              required
            />
          )}
          <EmailInput
            placeholder="אימייל"
            value={email}
            onValueChange={setEmail}
            style={inputStyle}
            required
          />
          <input
            type="password"
            placeholder="סיסמה"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={inputStyle}
            minLength={6}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
          {mode === 'signup' && <StrongPasswordSuggest onGenerate={setPassword} />}
          <button type="submit" disabled={loading} style={{ ...goldButtonStyle, marginTop: '0.5rem', opacity: loading ? 0.6 : 1 }}>
            {loading ? 'רגע...' : mode === 'login' ? 'התחברות' : 'הרשמה'}
          </button>
        </form>

        {mode === 'login' && (
          <Link href="/login/forgot-password" style={{ display: 'block', marginTop: '1rem', fontSize: 13, color: theme.textMuted }}>
            שכחת סיסמה?
          </Link>
        )}

        {error && (
          <p style={{ background: theme.errorBg, color: theme.errorText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1.25rem' }}>
            {error}
          </p>
        )}
        {alreadyRegistered && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginTop: '0.75rem', fontSize: 13 }}>
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{ background: 'transparent', border: 'none', color: theme.gold, cursor: 'pointer', padding: 0, fontSize: 13 }}
            >
              להתחברות
            </button>
            <Link href="/login/forgot-password" style={{ color: theme.gold }}>
              איפוס סיסמה
            </Link>
          </div>
        )}
        {unconfirmedEmail && (
          <button
            type="button"
            onClick={handleResendConfirmation}
            disabled={resending}
            style={{
              marginTop: '0.75rem', background: 'transparent', border: `1px solid ${theme.border}`,
              color: theme.text, borderRadius: 8, padding: '0.5rem 1rem', cursor: 'pointer',
              opacity: resending ? 0.6 : 1,
            }}
          >
            {resending ? 'שולחת...' : 'שליחה חוזרת של מייל האישור'}
          </button>
        )}
        {confirmMessage && (
          <p style={{ background: theme.successBg, color: theme.successText, padding: '0.75rem 1rem', borderRadius: 8, marginTop: '1.25rem' }}>
            {confirmMessage}
          </p>
        )}
      </div>
    </div>
  );
}
