import { apiRequestJson, downloadAuthorizedFile } from './httpClient';

/**
 * Executes an authorized request to workspace endpoints through the central client
 * (fresh Clerk JWT per call, single refreshed retry on 401, session-expired surfacing).
 * Supports `signal` for AbortController-based cancellation.
 */
async function workspaceFetch(endpoint, options = {}) {
    return apiRequestJson(endpoint, options);
}

/**
 * Lists workspaces for current user, optionally filtered by mode (QUICK_CONSULT | CASE_PROJECT).
 */
export async function listWorkspaces(mode = null) {
    const query = mode ? `?mode=${encodeURIComponent(mode)}` : '';
    return workspaceFetch(`/workspaces${query}`, { method: 'GET' });
}

/**
 * Retrieves full workspace details, fact ledger, latest brief, and document vault catalog.
 */
export async function getWorkspace(workspaceId) {
    return workspaceFetch(`/workspaces/${workspaceId}`, { method: 'GET' });
}

/**
 * Creates a fast Quick Consult workspace.
 */
export async function createQuickConsult(perspective = 'CLAIMANT_PETITIONER') {
    return workspaceFetch('/workspaces/quick-consult', {
        method: 'POST',
        body: JSON.stringify({ perspective }),
    });
}

/**
 * Creates a formal Case Project workspace.
 */
export async function createCaseProject({ caseTitle, clientName, perspective = 'CLAIMANT_PETITIONER' }) {
    return workspaceFetch('/workspaces/case-projects', {
        method: 'POST',
        body: JSON.stringify({ caseTitle, clientName, perspective }),
    });
}

/**
 * Promotes a Quick Consult workspace to a Case Project.
 */
export async function promoteWorkspace(workspaceId, { caseTitle, clientName, perspective, excludedDocumentIds = [] }) {
    return workspaceFetch(`/workspaces/${workspaceId}/promote`, {
        method: 'POST',
        body: JSON.stringify({ caseTitle, clientName, perspective, excludedDocumentIds }),
    });
}

/**
 * Runs the strategic two-pass pipeline within a workspace and updates the fact ledger.
 */
export async function runWorkspaceTriage(workspaceId, { userNarrative, userLocation = '' }) {
    return workspaceFetch(`/workspaces/${workspaceId}/triage`, {
        method: 'POST',
        body: JSON.stringify({ userNarrative, userLocation }),
    });
}

/**
 * Applies lawyer fact overrides and sets lock safeguards against AI regressions.
 */
export async function updateFactLedger(workspaceId, { updatedFacts, updatedRuleFacts, fieldsToLock = [] }) {
    return workspaceFetch(`/workspaces/${workspaceId}/facts`, {
        method: 'PATCH',
        body: JSON.stringify({ updatedFacts, updatedRuleFacts, fieldsToLock }),
    });
}

/**
 * Ingests a raw file (PDF, TXT, MD) into the workspace document vault.
 * Evaluates OCR Quality Gate, generates Page-OKF manifest + IRAC brief, and safe fact reconciliation.
 */
export async function uploadDocument(workspaceId, file, documentType = 'EVIDENCE_OTHER') {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', documentType);

    return workspaceFetch(`/workspaces/${workspaceId}/documents`, {
        method: 'POST',
        body: formData,
    });
}

/**
 * Retrieves the StructuredDocumentSummary and DocumentOkfManifest for a specific document.
 */
export async function getDocumentSummary(workspaceId, documentId) {
    return workspaceFetch(`/workspaces/${workspaceId}/documents/${documentId}/summary`, {
        method: 'GET',
    });
}

/**
 * Queries the workspace legal assistant grounded in CaseFactLedger and Page-OKF retrieved pages.
 */
export async function askWorkspaceAssistant(workspaceId, question) {
    return workspaceFetch(`/workspaces/${workspaceId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ question }),
    });
}

// ─── STEP 3: HYBRID OKF TEMPLATES & DRAFTING ENGINE ───

/**
 * Lists available master templates, optionally filtered by category or legal domain.
 */
export async function listTemplates(category = null, domain = null) {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (domain) params.append('domain', domain);
    const query = params.toString() ? `?${params.toString()}` : '';
    return workspaceFetch(`/templates${query}`, { method: 'GET' });
}

/**
 * Fetches the complete manifest, particulars, aiBlocks, and skeleton of a specific master template.
 */
export async function getTemplate(templateId) {
    return workspaceFetch(`/templates/${templateId}`, { method: 'GET' });
}

/**
 * Obtains procedural recommendations ranked by domain (+50), perspective (+40), and procedural rules (+25).
 */
export async function getTemplateRecommendations(workspaceId) {
    return workspaceFetch(`/workspaces/${workspaceId}/templates/recommendations`, { method: 'GET' });
}

/**
 * Initializes a new versioned draft (v1) with 0-token fact auto-filling.
 */
export async function initializeDraft(workspaceId, templateId, userProvidedOverrides = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts`, {
        method: 'POST',
        body: JSON.stringify({ templateId, userProvidedOverrides }),
    });
}

/**
 * Lists all drafts persisted within a workspace ordered by updatedAt descending.
 */
export async function listDrafts(workspaceId) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts`, { method: 'GET' });
}

/**
 * Fetches a specific draft by ID.
 */
export async function getDraft(workspaceId, draftId, { signal } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}`, { method: 'GET', signal });
}

/**
 * Updates scalar particulars with 0 tokens and strictly preserves previously synthesized AI narrative blocks.
 */
export async function updateDraftParticulars(workspaceId, draftId, updatedParticulars) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/particulars`, {
        method: 'PATCH',
        body: JSON.stringify(updatedParticulars),
    });
}

/**
 * Synthesizes isolated AI narrative blocks without modifying the statutory skeleton or verification clause.
 */
export async function populateAiNarrativeBlocks(workspaceId, draftId, customLawyerInstruction = '') {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/ai-populate`, {
        method: 'POST',
        body: JSON.stringify({ customLawyerInstruction }),
    });
}

/**
 * Queues AI narrative synthesis in the background (HTTP 202). Returns the draft with
 * populationStatus = POPULATING; poll getDraft until COMPLETED or FAILED.
 * HTTP 409 means a population run is already in progress for this draft.
 */
export async function populateAiNarrativeBlocksAsync(workspaceId, draftId, customLawyerInstruction = '', { signal } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/ai-populate-async`, {
        method: 'POST',
        body: JSON.stringify({ customLawyerInstruction }),
        signal,
    });
}

/**
 * Deterministic DraftHealthService report: { overallStatus: READY | NEEDS_ATTENTION | BLOCKED, score, checks[] }.
 */
export async function getDraftHealth(workspaceId, draftId, { signal } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/health`, { method: 'GET', signal });
}

/**
 * Persists the court format profile (SC_A4 | HC_A4 | HC_LEGAL | DISTRICT_STANDARD | LEGAL_NOTICE) used by exports.
 */
export async function updateDraftFormatProfile(workspaceId, draftId, courtFormatProfile) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/format-profile`, {
        method: 'PATCH',
        body: JSON.stringify({ courtFormatProfile }),
    });
}

/**
 * Saves a manual edit to ONE canonical DocumentBlock (by blockId) as rawContent.
 * Sibling blocks and the verification report (incl. strategyPlan) are untouched server-side.
 * lockBlock is omitted unless explicitly given, so the block's lock state is preserved.
 */
export async function updateDocumentBlockContent(workspaceId, draftId, blockId, rawContent, { lockBlock } = {}) {
    const body = { rawContent: rawContent ?? '' };
    if (typeof lockBlock === 'boolean') body.lockBlock = lockBlock;
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/blocks/${encodeURIComponent(blockId)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
    });
}

/**
 * Authenticated court-ready export download (.docx | .pdf) via fetch -> blob.
 * Filename is taken from the backend's Content-Disposition header.
 */
export async function downloadDraftExport(workspaceId, draftId, format, { fallbackTitle = 'Draft', version = null } = {}) {
    if (format !== 'docx' && format !== 'pdf') {
        throw new Error(`Unsupported export format: ${format}`);
    }
    const safeTitle = String(fallbackTitle || 'Draft').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Draft';
    const fallbackFilename = `${safeTitle}${version ? `_v${version}` : ''}.${format}`;
    return downloadAuthorizedFile(`/workspaces/${workspaceId}/drafts/${draftId}/export/${format}`, {
        method: 'GET',
        fallbackFilename,
    });
}

/**
 * Step 3.1: Refines an individual AI narrative block with chat directives and optional locking.
 */
export async function refineSingleAiBlock(workspaceId, draftId, blockKey, { lawyerInstruction = '', lockAfterRefine = true } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/blocks/${encodeURIComponent(blockKey)}/refine`, {
        method: 'POST',
        body: JSON.stringify({ lawyerInstruction, lockAfterRefine }),
    });
}

/**
 * Step 3.1: Updates an AI narrative block manually and toggles its lock state.
 */
export async function updateAiBlockManually(workspaceId, draftId, blockKey, { manualMarkdownContent = '', lockBlock = false } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/blocks/${encodeURIComponent(blockKey)}`, {
        method: 'PATCH',
        body: JSON.stringify({ manualMarkdownContent, lockBlock }),
    });
}

// ─── STEP 4: COURTROOM ARGUMENT PREP & ADVERSARIAL REBUTTAL MATRIX ───

/**
 * Generates or regenerates an end-to-end Courtroom Argument Sheet for a workspace.
 */
export async function generateArgumentSheet(workspaceId, { partyPerspective = null, customFocusInstruction = null } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments`, {
        method: 'POST',
        body: JSON.stringify({ partyPerspective, customFocusInstruction }),
    });
}

/**
 * Lists all courtroom argument sheets generated for a workspace.
 */
export async function listArgumentSheets(workspaceId) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments`, {
        method: 'GET',
    });
}

/**
 * Retrieves a specific courtroom argument sheet by ID.
 */
export async function getArgumentSheet(workspaceId, sheetId) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments/${sheetId}`, {
        method: 'GET',
    });
}

/**
 * Appends a targeted adversary contention and receives instant counter-rebuttal and authority anchors.
 */
export async function appendTargetedRebuttal(workspaceId, sheetId, oppositePartyContention) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments/${sheetId}/rebuttals`, {
        method: 'POST',
        body: JSON.stringify({ oppositePartyContention }),
    });
}

/**
 * Manually updates or locks/unlocks a specific legal submission in the argument sheet.
 */
export async function updateSubmission(workspaceId, sheetId, submissionId, { submission, lockSubmission = false } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments/${sheetId}/submissions/${encodeURIComponent(submissionId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ submission, lockSubmission }),
    });
}

// ─── CONTRACT EXTENSIONS: PROMPT ROUTER, 4-PILL INSPECTOR, CITATION MUTATOR & WAR-ROOM ───

/**
 * Submits a prompt to the Safe Prompt Router (View 1B).
 * In AUTO mode, executes silent triage and returns the 3 "What's next?" suggestion cards.
 */
export async function submitWorkspacePrompt(workspaceId, {
    promptText,
    executionMode = 'AUTO',
    responseLanguage = 'English',
    locationHint = '',
    partyPerspective = null,
    temporary = false,
} = {}) {
    const isRealWorkspace = workspaceId && workspaceId !== 'default-ws' && workspaceId !== 'ws-default' && workspaceId !== 'new';
    const target = isRealWorkspace ? `/workspaces/${workspaceId}/prompt` : '/workspaces/prompt';
    return workspaceFetch(target, {
        method: 'POST',
        body: JSON.stringify({
            promptText,
            executionMode,
            responseLanguage,
            locationHint,
            partyPerspective,
            temporary,
        }),
    });
}


/**
 * Unified 4-pill right inspector endpoint (Particulars | Cited | Statutes | Relevant) (View 2B).
 */
export async function getRightPaneInspector(workspaceId, { targetType = 'DRAFT', targetId = null } = {}) {
    const query = new URLSearchParams();
    if (targetType) query.append('targetType', targetType);
    if (targetId) query.append('targetId', targetId);
    return workspaceFetch(`/workspaces/${workspaceId}/inspector?${query.toString()}`, {
        method: 'GET',
    });
}

/**
 * Menu Item 1: Opens full judgment in-app IRAC + full-text slide-over drawer (0 external redirect).
 */
export async function getAuthorityDrawer(workspaceId, authorityId) {
    return workspaceFetch(`/workspaces/${workspaceId}/authorities/${encodeURIComponent(authorityId)}/drawer`, {
        method: 'GET',
    });
}

/**
 * Menu Items 4 & 5 & Relevant Tab: Mutates draft citation (USE_IN_DRAFT | REPLACE | REMOVE).
 */
export async function mutateDraftCitation(workspaceId, draftId, { action, targetAuthorityId, replacementAuthorityId = null, targetBlockKey = null } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/drafts/${draftId}/citations/mutate`, {
        method: 'POST',
        body: JSON.stringify({ action, targetAuthorityId, replacementAuthorityId, targetBlockKey }),
    });
}

/**
 * Mutates argument sheet citation (USE_IN_DRAFT | REPLACE | REMOVE).
 */
export async function mutateArgumentCitation(workspaceId, sheetId, { action, targetAuthorityId, replacementAuthorityId = null } = {}) {
    return workspaceFetch(`/workspaces/${workspaceId}/arguments/${sheetId}/citations/mutate`, {
        method: 'POST',
        body: JSON.stringify({ action, targetAuthorityId, replacementAuthorityId }),
    });
}

/**
 * Menu Item 6: Saves authority to matter.
 */
export async function saveAuthorityToMatter(workspaceId, authorityId) {
    return workspaceFetch(`/workspaces/${workspaceId}/authorities/${encodeURIComponent(authorityId)}/save`, {
        method: 'POST',
    });
}

/**
 * Attaches an orphan Quick Consult chat into an existing Case Project matter (View 3B).
 */
export async function attachChatToMatter(targetMatterWorkspaceId, sourceQuickConsultWorkspaceId) {
    return workspaceFetch(`/workspaces/${targetMatterWorkspaceId}/attach-chat/${sourceQuickConsultWorkspaceId}`, {
        method: 'POST',
    });
}

/**
 * Retrieves the full Matter Dashboard War-Room payload (View 3C).
 */
export async function getMatterDashboard(workspaceId) {
    return workspaceFetch(`/workspaces/${workspaceId}/dashboard`, {
        method: 'GET',
    });
}

/**
 * Permanently deletes a workspace and all associated documents, drafts, and arguments.
 */
export async function deleteWorkspace(workspaceId) {
    if (!workspaceId) throw new Error('workspaceId is required for deletion');
    return workspaceFetch(`/workspaces/${workspaceId}`, {
        method: 'DELETE',
    });
}

export default {
    listWorkspaces,
    getWorkspace,
    deleteWorkspace,
    createQuickConsult,
    createCaseProject,
    promoteWorkspace,
    runWorkspaceTriage,
    updateFactLedger,
    uploadDocument,
    getDocumentSummary,
    askWorkspaceAssistant,
    listTemplates,
    getTemplate,
    getTemplateRecommendations,
    initializeDraft,
    listDrafts,
    getDraft,
    updateDraftParticulars,
    populateAiNarrativeBlocks,
    populateAiNarrativeBlocksAsync,
    getDraftHealth,
    updateDraftFormatProfile,
    updateDocumentBlockContent,
    downloadDraftExport,
    refineSingleAiBlock,
    updateAiBlockManually,
    generateArgumentSheet,
    listArgumentSheets,
    getArgumentSheet,
    appendTargetedRebuttal,
    updateSubmission,
    submitWorkspacePrompt,
    getRightPaneInspector,
    getAuthorityDrawer,
    mutateDraftCitation,
    mutateArgumentCitation,
    saveAuthorityToMatter,
    attachChatToMatter,
    getMatterDashboard,
};
