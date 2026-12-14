import { useCallback, useEffect, useRef, useState } from 'react';
import { getDraft, populateAiNarrativeBlocksAsync } from '../services/workspaceApi';
import { isAbortError, isSessionExpiredError } from '../services/httpClient';

const POLL_INTERVAL_MS = 3000;
// Backend stale-POPULATING watchdog is 20 minutes; stop polling shortly after it.
const MAX_POLL_DURATION_MS = 22 * 60 * 1000;
const MAX_CONSECUTIVE_POLL_FAILURES = 3;

const IDLE_PROGRESS = { phase: 'IDLE', elapsedSeconds: 0, message: null };

function abortableSleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
            return;
        }
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        function onAbort() {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
        }
        signal.addEventListener('abort', onAbort, { once: true });
    });
}

/**
 * Drives `/ai-populate-async` + status polling for a single draft.
 *
 * Guarantees:
 * - In-flight lock: a second start() while one is running is ignored (no parallel generations).
 * - AbortController per run; aborted on unmount, so React 19 StrictMode double-mounts leave no orphan loops.
 * - Every poll tick goes through the central client, which asks Clerk for a fresh JWT per request.
 * - Terminal draft (COMPLETED / FAILED) is handed to onDraftUpdate exactly once per run.
 *
 * @param {{ workspaceId: string, onDraftUpdate: (draft: object) => void }} params
 */
export function useDraftPopulationPoller({ workspaceId, onDraftUpdate }) {
    const [isPopulating, setIsPopulating] = useState(false);
    const [progress, setProgress] = useState(IDLE_PROGRESS);
    const [error, setError] = useState(null);

    const controllerRef = useRef(null);
    const inFlightRef = useRef(false);
    const onDraftUpdateRef = useRef(onDraftUpdate);

    useEffect(() => {
        onDraftUpdateRef.current = onDraftUpdate;
    }, [onDraftUpdate]);

    useEffect(() => {
        return () => {
            controllerRef.current?.abort();
            controllerRef.current = null;
            inFlightRef.current = false;
        };
    }, []);

    // Switching workspace cancels any run that belonged to the previous one.
    useEffect(() => {
        return () => {
            controllerRef.current?.abort();
        };
    }, [workspaceId]);

    const pollUntilTerminal = useCallback(async (draftId, controller) => {
        const { signal } = controller;
        const startedAt = Date.now();
        let consecutiveFailures = 0;

        while (!signal.aborted) {
            await abortableSleep(POLL_INTERVAL_MS, signal);
            const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);

            if (Date.now() - startedAt > MAX_POLL_DURATION_MS) {
                throw new Error('Draft generation is taking longer than expected. Reload the draft in a few minutes to see the result.');
            }

            let draft;
            try {
                draft = await getDraft(workspaceId, draftId, { signal });
                consecutiveFailures = 0;
            } catch (err) {
                if (isAbortError(err) || isSessionExpiredError(err)) throw err;
                consecutiveFailures += 1;
                if (consecutiveFailures >= MAX_CONSECUTIVE_POLL_FAILURES) throw err;
                continue;
            }

            if (signal.aborted) return null;

            const status = draft?.populationStatus;
            if (status === 'COMPLETED' || status === 'IDLE') {
                return draft;
            }
            if (status === 'FAILED') {
                onDraftUpdateRef.current?.(draft);
                throw new Error(draft.populationError || 'AI draft generation failed. Please try again.');
            }
            setProgress({ phase: 'POPULATING', elapsedSeconds, message: 'Drafting narrative sections…' });
        }
        return null;
    }, [workspaceId]);

    const run = useCallback(async (draftId, kickoff) => {
        if (!workspaceId || !draftId || inFlightRef.current) return;
        inFlightRef.current = true;

        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;

        setIsPopulating(true);
        setError(null);
        setProgress({ phase: 'QUEUED', elapsedSeconds: 0, message: 'Queuing draft generation…' });

        try {
            if (kickoff) {
                await kickoff(controller.signal);
            }
            if (controller.signal.aborted) return;
            setProgress({ phase: 'POPULATING', elapsedSeconds: 0, message: 'Drafting narrative sections…' });

            const finalDraft = await pollUntilTerminal(draftId, controller);
            if (finalDraft && !controller.signal.aborted) {
                onDraftUpdateRef.current?.(finalDraft);
                setProgress({ phase: 'COMPLETED', elapsedSeconds: 0, message: null });
            }
        } catch (err) {
            if (isAbortError(err) || controller.signal.aborted) return;
            setError(err?.message || 'AI draft generation failed.');
            setProgress({ phase: 'FAILED', elapsedSeconds: 0, message: null });
        } finally {
            if (controllerRef.current === controller) {
                controllerRef.current = null;
                inFlightRef.current = false;
                setIsPopulating(false);
            }
        }
    }, [workspaceId, pollUntilTerminal]);

    /** Starts a new async generation for draftId (ignored while one is in flight). */
    const start = useCallback((draftId, customLawyerInstruction = '') => run(draftId, async (signal) => {
        try {
            const queued = await populateAiNarrativeBlocksAsync(workspaceId, draftId, customLawyerInstruction, { signal });
            if (queued && !signal.aborted) onDraftUpdateRef.current?.(queued);
        } catch (err) {
            // 409: a run is already in progress for this draft (e.g. another tab) — attach to it instead.
            if (err?.status === 409) return;
            throw err;
        }
    }), [run, workspaceId]);

    /** Attaches to a run already POPULATING on the server (e.g. after a page reload). */
    const resume = useCallback((draftId) => run(draftId, null), [run]);

    /**
     * Stops polling locally (the server-side run continues). Releases the lock synchronously so a
     * resume()/start() for another draft can begin immediately.
     */
    const cancel = useCallback(() => {
        const controller = controllerRef.current;
        controllerRef.current = null;
        inFlightRef.current = false;
        controller?.abort();
        setIsPopulating(false);
        setProgress(IDLE_PROGRESS);
    }, []);

    const clearError = useCallback(() => setError(null), []);

    return { isPopulating, progress, error, start, resume, cancel, clearError };
}

export default useDraftPopulationPoller;
