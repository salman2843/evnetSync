import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimit.js';
import { googleCallback, listProviders, startGoogle } from '../controllers/oauthController.js';

// Public routes: the browser arrives here from the auth screens without a token.
const router = Router();

router.get('/providers', listProviders);
router.get('/google/start', authLimiter, startGoogle);
router.get('/google/callback', authLimiter, googleCallback);

export default router;
