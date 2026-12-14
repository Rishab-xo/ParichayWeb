/**
 * Central authenticated HTTP client for ParichayApi.
 *
 * - Sends `Authorization: Bearer <jwt>` using a token fetched fresh from Clerk for every request.
 * - On 401, retries exactly ONCE with a force-refreshed token, then surfaces a session-expired state
 *   (SessionExpiredError + a window event the layout listens to). Never loops.
 * - Never sends or hardcodes `X-Clerk-User-Id`: the backend derives the caller from the JWT only.
 */
import { getValidAuthToken, formatAuthHeader } from './authTokenManager';
import { parseContentDispositionFilename } from '../utils/contentDisposition';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1.0').replace(/\/+$/, '');

export const SESSION_EXPIRED_EVENT = 'refirm:session-expired';

const SIGNED_OUT_MESSAGE = 'You are currently logged out. Please sign in to use this service.';
const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again to continue.';

export class ApiError extends Error {
    constructor(message, status = null, body = null) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.body = body;
    }
}

export class SessionExpiredError extends ApiError {
    constructor(message = SESSION_EXPIRED_MESSAGE) {
        super(message, 401, null);
        this.name = 'SessionExpiredError';
        this.code = 'SESSION_EXPIRED';
    }
}

export function isSessionExpiredError(err) {
    return err instanceof SessionExpiredError || err?.code === 'SESSION_EXPIRED';
}

export function isAbortError(err) {
    return err?.name === 'AbortError';
}

function notifySessionExpired() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
}

export function resolveApiUrl(endpoint) {
    if (/^https?:\/\//i.test(endpoint)) return endpoint;
    const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${API_BASE_URL}${clean}`;
}

function hasHeader(headers, name) {
    const lower = name.toLowerCase();
    return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

async function toApiError(response) {
    let message = response.status === 403
        ? 'You do not have access to this resource.'
        : `HTTP ${response.status} ${response.statusText}`;
    let body = null;
    try {
        const text = await response.text();
        if (text) {
            try {
                body = JSON.parse(text);
                message = body.message || body.error || message;
            } catch {
                body = text;
                message = text;
            }
        }
    } catch {
        // body unreadable: keep status-based message
    }
    return new ApiError(message, response.status, body);
}

/**
 * Performs an authenticated fetch and returns the OK `Response`.
 * Throws SessionExpiredError (after one refreshed retry) on 401, ApiError on other non-2xx, and
 * lets AbortError propagate unchanged.
 *
 * @param {string} endpoint - API path (relative to API_BASE_URL) or absolute URL
 * @param {RequestInit & { token?: string }} options - `token` optionally seeds the first attempt
 * @returns {Promise<Response>}
 */
export async function authorizedFetch(endpoint, options = {}) {
    const { token: seededToken, headers: extraHeaders = {}, body, ...init } = options;
    const url = resolveApiUrl(endpoint);

    const send = async (rawToken) => {
        const authHeader = formatAuthHeader(rawToken);
        const headers = {
            ...(authHeader ? { Authorization: authHeader } : {}),
            ...extraHeaders,
        };
        if (body !== undefined && body !== null && !(body instanceof FormData) && !hasHeader(headers, 'Content-Type')) {
            headers['Content-Type'] = 'application/json';
        }
        return fetch(url, { ...init, body, headers });
    };

    const firstToken = seededToken || await getValidAuthToken();
    let response = await send(firstToken);

    if (response.status === 401) {
        if (!firstToken) {
            notifySessionExpired();
            throw new SessionExpiredError(SIGNED_OUT_MESSAGE);
        }
        const freshToken = await getValidAuthToken(true);
        if (!freshToken) {
            notifySessionExpired();
            throw new SessionExpiredError();
        }
        response = await send(freshToken);
        if (response.status === 401) {
            notifySessionExpired();
            throw new SessionExpiredError();
        }
    }

    if (!response.ok) {
        throw await toApiError(response);
    }
    return response;
}

/**
 * Reads a response body: JSON for application/json, Blob for binary documents, text otherwise.
 * @param {Response} response
 */
export async function readResponseBody(response) {
    if (response.status === 204) return null;
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
        const text = await response.text();
        return text ? JSON.parse(text) : null;
    }
    if (
        contentType.includes('application/pdf')
        || contentType.includes('application/octet-stream')
        || contentType.includes('officedocument')
    ) {
        return response.blob();
    }
    return response.text();
}

/**
 * Authenticated JSON/text request convenience wrapper.
 */
export async function apiRequestJson(endpoint, options = {}) {
    const response = await authorizedFetch(endpoint, options);
    return readResponseBody(response);
}

/**
 * Authenticated file download: fetch -> blob -> object URL -> anchor click, always revoking the URL.
 * Filename comes from the exposed Content-Disposition header, falling back to `fallbackFilename`.
 *
 * @param {string} endpoint
 * @param {RequestInit & { fallbackFilename?: string }} options
 * @returns {Promise<string>} the filename used
 */
export async function downloadAuthorizedFile(endpoint, options = {}) {
    const { fallbackFilename = 'download', ...init } = options;
    const response = await authorizedFetch(endpoint, init);
    const blob = await response.blob();
    const filename = parseContentDispositionFilename(response.headers.get('content-disposition')) || fallbackFilename;

    let objectUrl = null;
    let anchor = null;
    try {
        objectUrl = URL.createObjectURL(blob);
        anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = filename;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
    } finally {
        if (anchor && anchor.parentNode) anchor.parentNode.removeChild(anchor);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    return filename;
}
