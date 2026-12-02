import './helpers/testEnv.js';
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import User from '../src/models/User.js';
import { clearDb, startDb, stopDb } from './helpers/db.js';

// Google is optional, so the tests switch the credentials on around the flow
// instead of relying on a developer's .env.
const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret'
};

function enableGoogle() {
  const previous = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET
  };
  Object.assign(process.env, GOOGLE_ENV);
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

// Replaces global fetch only for the duration of one sign-in.
function stubGoogle({ profile, tokenStatus = 200 } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    if (target === 'https://oauth2.googleapis.com/token') {
      if (tokenStatus !== 200) return jsonResponse({ error: 'invalid_grant' }, tokenStatus);
      return jsonResponse({ access_token: 'fake-access-token' });
    }
    if (target.startsWith('https://www.googleapis.com/oauth2/v3/userinfo')) {
      return jsonResponse(profile);
    }
    return original(url, options);
  };
  return () => { globalThis.fetch = original; };
}

const PROFILE = {
  sub: 'google-sub-123',
  email: 'gita@example.com',
  email_verified: true,
  name: 'Gita Rao'
};

// Walks /start -> Google (stubbed) -> /callback and returns the redirect.
async function completeFlow(agent, { profile = PROFILE, tokenStatus = 200, tamperState = false } = {}) {
  const restore = stubGoogle({ profile, tokenStatus });
  try {
    const start = await agent.get('/api/auth/google/start').redirects(0);
    assert.equal(start.status, 302);

    const authUrl = new URL(start.headers.location);
    assert.equal(authUrl.hostname, 'accounts.google.com');
    const state = authUrl.searchParams.get('state');
    assert.ok(state, 'the start route should sign a state value');

    const callbackState = tamperState ? `${state.slice(0, -2)}xx` : state;
    return await agent
      .get(`/api/auth/google/callback?code=test-code&state=${encodeURIComponent(callbackState)}`)
      .redirects(0);
  } finally {
    restore();
  }
}

function fragment(res) {
  const url = new URL(res.headers.location);
  assert.equal(url.pathname, '/auth/callback');
  return new URLSearchParams(url.hash.slice(1));
}

describe('Google sign-in', () => {
  before(startDb);
  after(stopDb);
  beforeEach(clearDb);

  test('lists no providers while Google is unconfigured', async () => {
    const previousId = process.env.GOOGLE_CLIENT_ID;
    const previousSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    try {
      const res = await request(app).get('/api/auth/providers');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data.providers, []);
    } finally {
      if (previousId !== undefined) process.env.GOOGLE_CLIENT_ID = previousId;
      if (previousSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = previousSecret;
    }
  });

  test('lists Google once configured', async () => {
    const restore = enableGoogle();
    try {
      const res = await request(app).get('/api/auth/providers');
      assert.deepEqual(res.body.data.providers, ['google']);
    } finally {
      restore();
    }
  });

  test('creates a passwordless planner on the first Google sign-in', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      const res = await completeFlow(agent);
      assert.equal(res.status, 302);

      const params = fragment(res);
      const token = params.get('token');
      assert.ok(token, 'the callback should return a session token');

      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      assert.equal(me.status, 200);
      assert.equal(me.body.data.user.email, PROFILE.email);
      assert.equal(me.body.data.user.name, PROFILE.name);
      assert.equal(me.body.data.user.hasPassword, false);

      const stored = await User.findOne({ email: PROFILE.email });
      assert.equal(stored.oauthAccounts[0].providerId, PROFILE.sub);
    } finally {
      restore();
    }
  });

  test('sets a first password for a Google-only account', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      const params = fragment(await completeFlow(agent));
      const token = params.get('token');

      // No currentPassword: the account had none.
      const change = await request(app)
        .put('/api/profile/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ newPassword: 'firstpassword' });

      assert.equal(change.status, 200);
      assert.equal(change.body.data.user.hasPassword, true);

      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: PROFILE.email, password: 'firstpassword' });
      assert.equal(login.status, 200);
    } finally {
      restore();
    }
  });

  test('links Google to an existing password account', async () => {
    const restore = enableGoogle();
    try {
      await request(app).post('/api/auth/register').send({
        name: 'Gita Rao',
        email: PROFILE.email,
        password: 'password123'
      });

      const agent = request.agent(app);
      const params = fragment(await completeFlow(agent));
      assert.ok(params.get('token'));

      const me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${params.get('token')}`);
      assert.equal(me.body.data.user.hasPassword, true);

      assert.equal(await User.countDocuments({ email: PROFILE.email }), 1);

      // The original password still works, proving it was not replaced.
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: PROFILE.email, password: 'password123' });
      assert.equal(login.status, 200);
    } finally {
      restore();
    }
  });

  test('reuses the linked planner on later sign-ins', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      await completeFlow(agent);
      const second = await completeFlow(agent);
      assert.ok(fragment(second).get('token'));
      assert.equal(await User.countDocuments({ email: PROFILE.email }), 1);
    } finally {
      restore();
    }
  });

  test('rejects a tampered state value', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      const res = await completeFlow(agent, { tamperState: true });
      assert.equal(res.status, 302);
      assert.equal(fragment(res).get('error'), 'state');
      assert.equal(await User.countDocuments(), 0);
    } finally {
      restore();
    }
  });

  test('reports a cancelled consent screen', async () => {
    const restore = enableGoogle();
    try {
      const res = await request(app)
        .get('/api/auth/google/callback?error=access_denied')
        .redirects(0);
      assert.equal(fragment(res).get('error'), 'denied');
    } finally {
      restore();
    }
  });

  test('refuses an unverified Google email', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      const res = await completeFlow(agent, {
        profile: { ...PROFILE, email_verified: false }
      });
      assert.equal(fragment(res).get('error'), 'email_unverified');
      assert.equal(await User.countDocuments(), 0);
    } finally {
      restore();
    }
  });

  test('handles a rejected token exchange', async () => {
    const restore = enableGoogle();
    try {
      const agent = request.agent(app);
      const res = await completeFlow(agent, { tokenStatus: 400 });
      assert.equal(fragment(res).get('error'), 'failed');
      assert.equal(await User.countDocuments(), 0);
    } finally {
      restore();
    }
  });
});
