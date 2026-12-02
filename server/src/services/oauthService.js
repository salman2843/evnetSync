import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { config } from '../config/env.js';
import httpError from '../utils/httpError.js';
import { EMAIL_PATTERN, normalizeEmail } from '../utils/validation.js';
import { getPublicUser, issueToken } from './authService.js';

// Google endpoints. Kept as constants so tests can assert on the URLs.
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

// `state` is signed with the same secret as session tokens, but a different
// purpose so a login token can never be passed off as OAuth state.
const STATE_PURPOSE = 'google-oauth-state';
const STATE_TTL = '10m';

// Errors that end up as a short code in the frontend URL fragment, never as
// raw provider text.
function oauthError(code, message, statusCode = 400) {
  const error = httpError(message, statusCode);
  error.oauthCode = code;
  return error;
}

export function buildGoogleAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    // Show the account picker instead of silently reusing the last account.
    prompt: 'select_account'
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

// A random nonce, signed so the callback can detect tampering or expiry. The
// nonce is also stored in an httpOnly cookie and must match, which stops an
// attacker from feeding the planner a callback URL for a different account.
export function createOAuthState() {
  if (!config.jwtSecret) throw new Error('JWT_SECRET is not configured');
  const nonce = randomBytes(16).toString('hex');
  const token = jwt.sign({ purpose: STATE_PURPOSE, nonce }, config.jwtSecret, { expiresIn: STATE_TTL });
  return { token, nonce };
}

export function verifyOAuthState(stateToken, cookieNonce) {
  if (!stateToken || !cookieNonce || !config.jwtSecret) return false;
  try {
    const payload = jwt.verify(stateToken, config.jwtSecret);
    return payload.purpose === STATE_PURPOSE && payload.nonce === cookieNonce;
  } catch {
    return false;
  }
}

// Exchanges the one-time code for an access token. `fetchImpl` is injectable so
// tests never call Google.
export async function exchangeGoogleCode(code, { fetchImpl = fetch } = {}) {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: config.googleRedirectUri,
      grant_type: 'authorization_code'
    })
  });

  if (!response.ok) throw oauthError('failed', 'Google did not accept the sign-in code', 502);

  const data = await response.json();
  if (!data.access_token) throw oauthError('failed', 'Google did not return an access token', 502);
  return data.access_token;
}

// Reads the basic profile Google shares for the granted scopes.
export async function fetchGoogleProfile(accessToken, { fetchImpl = fetch } = {}) {
  const response = await fetchImpl(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });

  if (!response.ok) throw oauthError('failed', 'Could not read your Google profile', 502);

  const data = await response.json();
  return {
    providerId: data.sub || '',
    email: normalizeEmail(data.email),
    emailVerified: data.email_verified === true,
    name: typeof data.name === 'string' ? data.name.trim() : ''
  };
}

function googleAccount(profile) {
  return {
    provider: 'google',
    providerId: profile.providerId,
    email: profile.email,
    linkedAt: new Date()
  };
}

// Three cases, in order:
//   1. This Google account already signed in before -> use that planner.
//   2. The email belongs to a password account -> link Google to it.
//   3. Nobody has the email -> create a passwordless planner.
export async function findOrCreateOAuthUser(profile) {
  if (!profile.providerId) throw oauthError('failed', 'Google did not return an account id');
  if (!profile.email || !EMAIL_PATTERN.test(profile.email)) {
    throw oauthError('email_missing', 'Google did not share a valid email address');
  }
  // Without a verified email we could be linking to an address the person does
  // not control, so refuse instead of guessing.
  if (!profile.emailVerified) {
    throw oauthError('email_unverified', 'Verify your Google email address before signing in', 403);
  }

  let user = await User.findOne({
    oauthAccounts: { $elemMatch: { provider: 'google', providerId: profile.providerId } }
  });

  if (!user) {
    user = await User.findOne({ email: profile.email });

    if (user) {
      // Google has verified this address, so linking is safe. Refuse only if a
      // different Google account is already attached to the planner.
      const linkedToAnother = user.oauthAccounts.some(
        (account) => account.provider === 'google' && account.providerId !== profile.providerId
      );
      if (linkedToAnother) {
        throw oauthError('email_taken', 'This email is linked to a different Google account', 409);
      }
      if (!user.oauthAccounts.some((account) => account.provider === 'google')) {
        user.oauthAccounts.push(googleAccount(profile));
        await user.save();
      }
    } else {
      try {
        user = await User.create({
          name: (profile.name || profile.email.split('@')[0]).slice(0, 80),
          email: profile.email,
          hasPassword: false,
          oauthAccounts: [googleAccount(profile)]
        });
      } catch (error) {
        // Two first-time sign-ins can race on the unique email index. The
        // second one then simply links to the account the first one created.
        if (error.code !== 11000) throw error;
        user = await User.findOne({ email: profile.email });
        if (!user) throw error;
        user.oauthAccounts.push(googleAccount(profile));
        await user.save();
      }
    }
  }

  return { user: getPublicUser(user), token: issueToken(user._id) };
}

// Full callback side of the flow: code -> access token -> profile -> planner.
export async function completeGoogleLogin(code, options = {}) {
  if (!config.googleOAuthEnabled) throw oauthError('not_configured', 'Google sign-in is not configured', 503);
  if (!code) throw oauthError('failed', 'Google did not return a sign-in code');
  const accessToken = await exchangeGoogleCode(code, options);
  const profile = await fetchGoogleProfile(accessToken, options);
  return findOrCreateOAuthUser(profile);
}
