import { getValidAuthToken, formatAuthHeader } from '../services/authTokenManager';
import { API_BASE_URL, apiRequestJson, downloadAuthorizedFile } from '../services/httpClient';

export { getValidAuthToken, formatAuthHeader };

/**
 * Generic request helper. Delegates to the central authenticated client (fresh Clerk JWT per call,
 * single refreshed retry on 401, clean session-expired error).
 */
async function apiRequest(endpoint, options = {}, customToken = null) {
    return apiRequestJson(endpoint, { ...options, token: customToken || undefined });
}

// ─────────────────────────────────────────────────────────────
// TRIAGE API ENDPOINTS (/triage)
// ─────────────────────────────────────────────────────────────

/**
 * Start a new AI legal triage intake session.
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<{ sessionId: string, status: string, message: string }>}
 */
export async function startTriageSession(token = null) {
    return apiRequest('/triage/start', {
        method: 'POST',
    }, token);
}

/**
 * Send an intake message in a multi-turn chat session with memory.
 * If sessionId is null/undefined, the backend generates a new session and returns it.
 * @param {string} message - User's input text
 * @param {string} [sessionId] - Optional session ID
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<{ sessionId: string, reply: string, nextQuestion: string, status: string, isComplete: boolean, complete: boolean, issueCategory: string, isEmergency: boolean, extractedFacts: string[] }>}
 */
export async function sendTriageChat(message, sessionId = null, token = null) {
    return apiRequest('/triage/chat', {
        method: 'POST',
        body: JSON.stringify({
            message,
            sessionId: sessionId || undefined
        }),
    }, token);
}

/**
 * Send an intake message in an active triage session.
 * @param {string} sessionId - UUID of the session
 * @param {string} message - User's input text
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<{ sessionId: string, isComplete: boolean, nextQuestion: string, issueCategory: string, isEmergency: boolean, extractedFacts: Record<string, any> }>}
 */
export async function sendTriageMessage(sessionId, message, token = null) {
    return sendTriageChat(message, sessionId, token);
}

/**
 * Retrieve the current session state and chat history.
 * @param {string} sessionId - UUID of the session
 * @param {string} [token] - Optional Clerk JWT token
 */
export async function getTriageSession(sessionId, token = null) {
    return apiRequest(`/triage/${sessionId}`, {
        method: 'GET',
    }, token);
}

// ─────────────────────────────────────────────────────────────
// DRAFT GENERATION API ENDPOINTS (/draft)
// ─────────────────────────────────────────────────────────────

/**
 * Generate a legal brief draft in Markdown format using Spring AI RAG.
 * @param {string} facts - Extracted facts or narrative
 * @param {string} domain - Legal domain/category
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<string>} Markdown draft string
 */
export async function generateDraftBrief(factsPayload, domain, options = {}, token = null) {
    const body = typeof factsPayload === 'object' && factsPayload !== null && !Array.isArray(factsPayload)
        ? factsPayload
        : {
            facts: typeof factsPayload === 'string' ? factsPayload : '',
            domain: domain,
            categoryLabel: options.categoryLabel || domain,
            gatheredFacts: options.gatheredFacts || null,
            sessionId: options.sessionId || null,
        };
    return apiRequest('/draft/generate', {
        method: 'POST',
        body: JSON.stringify(body),
    }, token);
}

export async function generateDraftFromSession(sessionId, token = null) {
    return apiRequest(`/draft/generate/${sessionId}`, {
        method: 'POST',
    }, token);
}

/**
 * Force-complete a triage session (Soft Gate override).
 * Marks the session as READY_FOR_DRAFTING even if coverage < 70%.
 * @param {string} sessionId - UUID of the session
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<{ sessionId: string, status: string, message: string }>}
 */
export async function forceCompleteSession(sessionId, token = null) {
    return apiRequest(`/triage/${sessionId}/force-complete`, {
        method: 'POST',
    }, token);
}

// ─────────────────────────────────────────────────────────────
// EXPORT API ENDPOINTS (/export)
// ─────────────────────────────────────────────────────────────

/**
 * Export document HTML content as PDF or DOCX file blob.
 * @param {'pdf' | 'docx'} format
 * @param {string} htmlContent - Final edited HTML from TipTap
 * @param {string} [token] - Optional Clerk JWT token
 * @returns {Promise<Blob>}
 */
export async function exportDocument(format, htmlContent, token = null) {
    return apiRequest(`/export/${format}`, {
        method: 'POST',
        body: JSON.stringify({ htmlContent }),
    }, token);
}

/**
 * Authenticated download of an exported HTML document (fetch -> blob -> browser download).
 * @param {'pdf' | 'docx'} format
 * @param {string} htmlContent
 * @returns {Promise<string>} filename used
 */
export async function downloadExportedDocument(format, htmlContent) {
    return downloadAuthorizedFile(`/export/${format}`, {
        method: 'POST',
        body: JSON.stringify({ htmlContent }),
        fallbackFilename: format === 'docx' ? 'Legal_Brief.docx' : 'Refirm_Legal_Strategy.pdf',
    });
}

// ─────────────────────────────────────────────────────────────
// AI TEST & DIAGNOSTICS ENDPOINTS (/ai)
// ─────────────────────────────────────────────────────────────

/**
 * Diagnostic call to test AI connectivity
 */
export async function testAiConnection(message = 'Hello', model = '', token = null) {
    return apiRequest('/ai/test', {
        method: 'POST',
        body: JSON.stringify({ message, model }),
    }, token);
}

/**
 * Submit case narrative and location to the Two-Pass Legal Pipeline (/triage/pipeline-brief).
 * @param {string} userNarrative - Factual client dispute narrative
 * @param {string} location - Jurisdiction / city (e.g., "Gurugram")
 * @param {string} [token] - Optional auth token
 * @returns {Promise<{ brief: string, location: string }>}
 */
export async function submitPipelineBrief(userNarrative, location = '', token = null) {
    return apiRequest('/triage/pipeline-brief', {
        method: 'POST',
        body: JSON.stringify({
            userNarrative,
            location,
        }),
    }, token);
}

export default {
    startTriageSession,
    sendTriageMessage,
    getTriageSession,
    generateDraftBrief,
    generateDraftFromSession,
    forceCompleteSession,
    exportDocument,
    downloadExportedDocument,
    testAiConnection,
    API_BASE_URL,
};
