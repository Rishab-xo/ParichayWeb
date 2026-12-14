import { useEffect } from 'react';
import { useAuth, useClerk } from '@clerk/clerk-react';
import { registerAuthState } from '../services/authTokenManager';

/**
 * Bridges Clerk's live `useAuth()` state into the non-React auth token manager so every API call
 * can ask Clerk for a fresh JWT. The token itself is never stored (not in state, not on window).
 * In development builds only, the current Bearer token is logged once per sign-in for API testing.
 */
const JwtConsoleLogger = () => {
    const { getToken, isSignedIn, isLoaded } = useAuth();
    const clerk = useClerk();

    useEffect(() => {
        registerAuthState({ getToken, isLoaded, isSignedIn });
    }, [getToken, isLoaded, isSignedIn]);

    useEffect(() => {
        if (!isLoaded) return;

        window.openSignIn = () => clerk.openSignIn();

        if (!import.meta.env.DEV) return;

        let cancelled = false;
        if (isSignedIn) {
            getToken()
                .then((token) => {
                    if (!cancelled && token) console.log(`Bearer ${token}`);
                })
                .catch((err) => console.error('Failed to get JWT:', err));
        } else {
            console.log('🔒 You are not signed in. Please click Sign In (or run openSignIn() in console) to get your Bearer token.');
        }
        return () => {
            cancelled = true;
        };
    }, [isSignedIn, isLoaded, getToken, clerk]);

    return null;
};

export default JwtConsoleLogger;
