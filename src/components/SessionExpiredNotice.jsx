import { useEffect, useState } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { SESSION_EXPIRED_EVENT } from '../services/httpClient';

/**
 * Clean, non-blocking session-expired banner. Shown when the API client gives up after its single
 * refreshed 401 retry. Offers a re-sign-in; never retries requests by itself.
 */
const SessionExpiredNotice = () => {
    const clerk = useClerk();
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const onExpired = () => setVisible(true);
        window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    }, []);

    if (!visible) return null;

    const handleSignIn = () => {
        setVisible(false);
        try {
            clerk.openSignIn();
        } catch {
            clerk.redirectToSignIn();
        }
    };

    return (
        <div
            role="alert"
            style={{
                position: 'fixed',
                top: 12,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 10000,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 14px',
                background: '#fff7ed',
                border: '1px solid #fdba74',
                borderRadius: 10,
                color: '#7c2d12',
                fontSize: '0.86rem',
                boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
            }}
        >
            <span>Your session has expired. Sign in again to continue.</span>
            <button
                type="button"
                onClick={handleSignIn}
                style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #ea580c', background: '#ea580c', color: '#fff', cursor: 'pointer' }}
            >
                Sign in
            </button>
            <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setVisible(false)}
                style={{ border: 'none', background: 'transparent', color: '#7c2d12', cursor: 'pointer' }}
            >
                ✕
            </button>
        </div>
    );
};

export default SessionExpiredNotice;
