/**
 * Auth Token Manager
 * Single source of truth for obtaining a Clerk JWT outside React components.
 *
 * Rules (Step 2A):
 * - The JWT is NEVER cached here, in React state, or on `window`. Every call asks Clerk's
 *   `getToken()` (which itself refreshes short-lived tokens) for the current token.
 * - Requests are gated until Clerk reports `isLoaded`; when the user is signed out, no token is sent.
 * - The caller identity is derived by the backend from the JWT only (no X-Clerk-User-Id header).
 */

const AUTH_LOAD_TIMEOUT_MS = 10000;

let authState = {
    getToken: null,
    isLoaded: false,
    isSignedIn: false,
};

let loadWaiters = [];

function flushLoadWaiters() {
    const waiters = loadWaiters;
    loadWaiters = [];
    waiters.forEach((resolve) => resolve());
}

/**
 * Registers the live Clerk auth state from `useAuth()` (see JwtConsoleLogger / auth bridge).
 * @param {{ getToken?: Function, isLoaded?: boolean, isSignedIn?: boolean }} next
 */
export function registerAuthState({ getToken, isLoaded, isSignedIn }) {
    authState = {
        getToken: typeof getToken === 'function' ? getToken : authState.getToken,
        isLoaded: Boolean(isLoaded),
        isSignedIn: Boolean(isSignedIn),
    };
    if (authState.isLoaded) {
        flushLoadWaiters();
    }
}

/**
 * Backward-compatible registration of only the token provider.
 * @param {Function} providerFn - Clerk `getToken` function
 */
export function registerTokenProvider(providerFn) {
    registerAuthState({ ...authState, getToken: providerFn });
}

/**
 * Resolves once Clerk has loaded (or after a bounded timeout, so public endpoints never hang).
 */
function waitForAuthLoaded() {
    if (authState.isLoaded) return Promise.resolve();
    return new Promise((resolve) => {
        const onLoaded = () => {
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(() => {
            loadWaiters = loadWaiters.filter((w) => w !== onLoaded);
            resolve();
        }, AUTH_LOAD_TIMEOUT_MS);
        loadWaiters.push(onLoaded);
    });
}

/**
 * Obtains the current Clerk JWT, fresh from Clerk on every call.
 * @param {boolean} forceRefresh - When true, bypasses Clerk's internal cache (`skipCache`)
 * @returns {Promise<string|null>} the JWT, or null when signed out / unavailable
 */
export async function getValidAuthToken(forceRefresh = false) {
    await waitForAuthLoaded();
    if (!authState.isLoaded || !authState.isSignedIn || !authState.getToken) {
        return null;
    }
    try {
        const token = await authState.getToken(forceRefresh ? { skipCache: true } : undefined);
        return token || null;
    } catch (err) {
        console.warn('[AuthTokenManager] Clerk getToken failed:', err?.message || err);
        return null;
    }
}

/**
 * Formats a Bearer Authorization header cleanly.
 * Prevents double "Bearer ", double spaces, or empty/undefined tokens.
 * @param {string|null} token
 * @returns {string|null}
 */
export function formatAuthHeader(token) {
    if (!token || typeof token !== 'string') return null;
    const clean = token.replace(/^Bearer\s+/i, '').trim();
    if (!clean || clean === 'undefined' || clean === 'null') return null;
    return `Bearer ${clean}`;
}

export default {
    registerAuthState,
    registerTokenProvider,
    getValidAuthToken,
    formatAuthHeader,
};
