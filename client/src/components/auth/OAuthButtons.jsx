import { useEffect, useState } from 'react';
import Button from '../ui/Button.jsx';
import { providersRequest } from '../../api/auth.js';
import { apiOrigin } from '../../lib/assets.js';

// Google's mark is a fixed four-colour asset. It is never recoloured; the
// button around it follows our own tokens.
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59A14.5 14.5 0 0 1 9.75 24c0-1.6.28-3.14.78-4.59l-7.98-6.19A23.94 23.94 0 0 0 0 24c0 3.88.93 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

// Renders nothing at all when Google is not configured, including the divider,
// so the screens keep their original rhythm. The start route is a plain link:
// the browser leaves the app, so no token or client secret touches this page.
export default function OAuthButtons({ className = '' }) {
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    providersRequest()
      .then((providers) => {
        if (active) setGoogleEnabled(providers.includes('google'));
      })
      // A failed check only hides the option; email sign-in still works.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!googleEnabled) return null;

  return (
    <div className={className}>
      <Button
        href={`${apiOrigin()}/api/auth/google/start`}
        variant="secondary"
        className="w-full"
      >
        <GoogleMark />
        Continue with Google
      </Button>

      <div className="mt-6 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[0.7rem] uppercase tracking-[0.16em] text-muted">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
