import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import BrandMark from '../components/BrandMark.jsx';
import Button from '../components/ui/Button.jsx';
import FullScreenLoader from '../components/FullScreenLoader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';

// The backend sends short codes, never raw provider text, so the wording here
// is the only place a planner sees what went wrong.
const ERROR_MESSAGES = {
  not_configured: 'Google sign-in is not available yet. Use your email and password for now.',
  denied: 'Google sign-in was cancelled. You can try again or use your password.',
  state: 'That sign-in link has expired. Please start again from the sign-in screen.',
  email_missing: 'Google did not share an email address, so we could not create your account.',
  email_unverified: 'Verify your Google email address first, then try again.',
  email_taken: 'This email is already linked to a different Google account.',
  failed: 'Google sign-in did not finish. Please try again.'
};

function readFragment() {
  const raw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  return new URLSearchParams(raw);
}

// Landing point for both outcomes of the Google flow:
// /auth/callback#token=<jwt> or /auth/callback#error=<code>
export default function OAuthCallback() {
  usePageTitle('Signing in');

  const { loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [fragment] = useState(readFragment);
  const [failed, setFailed] = useState(!fragment.get('token'));
  const started = useRef(false);

  const token = fragment.get('token');
  const errorCode = fragment.get('error');

  useEffect(() => {
    // Strip the fragment before the request, and only inside the effect: React
    // StrictMode calls state initialisers twice, so that function must not
    // mutate the URL or the second pass would see an empty hash.
    window.history.replaceState(null, '', window.location.pathname);

    // A ref guard keeps React StrictMode's double effect from running twice.
    if (!token || started.current) return;
    started.current = true;

    loginWithToken(token)
      .then(() => navigate('/dashboard', { replace: true }))
      .catch(() => setFailed(true));
    // loginWithToken is recreated by the provider; the token is handled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!failed) return <FullScreenLoader label="Finishing your Google sign-in" />;

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-6 py-12">
      <div className="w-full max-w-[24rem] text-center">
        <BrandMark className="mx-auto h-9 w-9 text-brand" />

        <span className="mx-auto mt-8 flex h-11 w-11 items-center justify-center rounded-full bg-danger/[0.07] text-danger">
          <AlertCircle size={20} aria-hidden="true" />
        </span>

        <h1 className="mt-5 font-display text-[1.9rem] leading-[1.1] tracking-[-0.02em] text-ink">
          We couldn&rsquo;t finish signing you in
        </h1>
        <p className="mx-auto mt-3 max-w-[34ch] text-[0.92rem] leading-relaxed text-muted">
          {ERROR_MESSAGES[errorCode] || ERROR_MESSAGES.failed}
        </p>

        <Button className="mt-7 w-full" onClick={() => navigate('/login', { replace: true })}>
          Back to sign in
        </Button>

        <p className="mt-5 text-[0.83rem] text-muted">
          New here?{' '}
          <button
            type="button"
            onClick={() => navigate('/register', { replace: true })}
            className="font-medium text-brand underline decoration-brand/30 underline-offset-4 transition-colors hover:text-brand-hover hover:decoration-brand"
          >
            Create an account
          </button>
        </p>
      </div>
    </main>
  );
}
