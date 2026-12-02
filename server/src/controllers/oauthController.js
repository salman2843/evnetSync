import { config } from '../config/env.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  buildGoogleAuthUrl,
  completeGoogleLogin,
  createOAuthState,
  verifyOAuthState
} from '../services/oauthService.js';

// The nonce lives in an httpOnly cookie for the few seconds the consent screen
// is open. Path is narrowed to the Google routes so it is sent nowhere else.
const STATE_COOKIE = 'eventsync_google_state';
const STATE_COOKIE_PATH = '/api/auth/google';
const STATE_COOKIE_MAX_AGE = 10 * 60 * 1000;

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function clearStateCookie(res) {
  res.clearCookie(STATE_COOKIE, { path: STATE_COOKIE_PATH });
}

// Every outcome returns to one frontend route. The token rides in the fragment
// so it never reaches server logs, the Referer header, or a CDN cache.
function redirectToClient(res, fragment) {
  const origin = (config.clientUrls[0] || 'http://localhost:5173').replace(/\/$/, '');
  res.set('Cache-Control', 'no-store');
  return res.redirect(`${origin}/auth/callback#${new URLSearchParams(fragment).toString()}`);
}

function redirectWithError(res, code) {
  return redirectToClient(res, { error: code });
}

// Tells the auth screens which buttons to render without exposing any secret.
export function listProviders(_req, res) {
  return sendSuccess(res, { providers: config.googleOAuthEnabled ? ['google'] : [] }, 'Sign-in providers loaded');
}

export function startGoogle(_req, res) {
  if (!config.googleOAuthEnabled) return redirectWithError(res, 'not_configured');

  const { token, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: STATE_COOKIE_MAX_AGE,
    path: STATE_COOKIE_PATH
  });
  res.set('Cache-Control', 'no-store');
  return res.redirect(buildGoogleAuthUrl(token));
}

export const googleCallback = asyncHandler(async (req, res) => {
  const cookieNonce = readCookie(req, STATE_COOKIE);
  clearStateCookie(res);

  // The planner pressed "Cancel" on Google's consent screen.
  if (req.query.error) {
    return redirectWithError(res, req.query.error === 'access_denied' ? 'denied' : 'failed');
  }

  const stateToken = typeof req.query.state === 'string' ? req.query.state : '';
  if (!verifyOAuthState(stateToken, cookieNonce)) {
    return redirectWithError(res, 'state');
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';

  try {
    const data = await completeGoogleLogin(code);
    return redirectToClient(res, { token: data.token });
  } catch (error) {
    // Expected OAuth problems map to a short code the screen can explain.
    if (error.oauthCode) return redirectWithError(res, error.oauthCode);
    console.error('Google sign-in failed:', error.message);
    return redirectWithError(res, 'failed');
  }
});
