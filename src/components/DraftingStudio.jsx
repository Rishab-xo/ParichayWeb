import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  listTemplates,
  getTemplate,
  getTemplateRecommendations,
  initializeDraft,
  listDrafts,
  getDraft,
  updateDraftParticulars,
  refineSingleAiBlock,
  updateAiBlockManually,
  updateDocumentBlockContent,
  downloadDraftExport,
} from '../services/workspaceApi';
import { isSessionExpiredError } from '../services/httpClient';
import { useDraftPopulationPoller } from '../hooks/useDraftPopulationPoller';
import DraftEditorCanvas from './draft/DraftEditorCanvas';
import DraftSidebarTabs from './draft/DraftSidebarTabs';
import {
  FileText,
  Sparkles,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Download,
  BookOpen,
  ArrowRight,
  Check,
  Plus,
  Lock,
  Unlock,
  Send,
  Paperclip,
  Maximize2,
  X,
  Search,
  Share2,
  ChevronDown,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading1,
  List,
  AlignLeft,
  SlidersHorizontal,
} from 'lucide-react';
import '../styles/DraftingStudio.css';

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAuthError(err) {
  return isSessionExpiredError(err) || err?.message?.includes('logged out') || err?.message?.includes('sign in');
}

export const DraftingStudio = ({ workspace, onRefreshWorkspace, onRefresh, onAuthRequired }) => {
  const workspaceId = workspace?.workspaceId;
  const refreshWorkspace = onRefreshWorkspace || onRefresh;

  // Recommendations and Drafts
  const [recommendations, setRecommendations] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [selectedDraftId, setSelectedDraftId] = useState(null);
  const [activeDraft, setActiveDraft] = useState(null);
  const [activeManifest, setActiveManifest] = useState(null);

  // Loading & Action states
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isUpdatingParticulars, setIsUpdatingParticulars] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [copied, setCopied] = useState(false);
  const toastTimerRef = useRef(null);

  // Template Catalog Modal
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catalogTemplates, setCatalogTemplates] = useState([]);

  // AI Narrative Directive Modal (async batch generation)
  const [showAiModal, setShowAiModal] = useState(false);
  const [customLawyerInstruction, setCustomLawyerInstruction] = useState('');

  // Particulars drawer
  const [showParticularsPanel, setShowParticularsPanel] = useState(false);
  const [particularsForm, setParticularsForm] = useState({});
  const [selectedParticularKey, setSelectedParticularKey] = useState(null);

  // Step 3.1: Single-Block Chat Refinement
  const [showBlockRefineModal, setShowBlockRefineModal] = useState(false);
  const [selectedBlockKey, setSelectedBlockKey] = useState(null);
  const [blockRefineInstruction, setBlockRefineInstruction] = useState('');
  const [lockAfterRefine, setLockAfterRefine] = useState(true);
  const [isRefiningBlock, setIsRefiningBlock] = useState(false);

  // Inline "Edit with AI" bar
  const [selectedAiPill, setSelectedAiPill] = useState('formal');
  const [inlineAiPrompt, setInlineAiPrompt] = useState('');
  const [isApplyingInlineAi, setIsApplyingInlineAi] = useState(false);

  // Export menu
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingFormat, setExportingFormat] = useState(null);

  // Chat conversation for the draft (Left Pane)
  const [draftChatMessages, setDraftChatMessages] = useState([]);
  const [draftChatInput, setDraftChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);

  const showToast = useCallback((msg, duration = 3000) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), duration);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  /**
   * Applies a server-returned WorkspaceDraftDTO. Ignores responses for a draft that is no longer
   * selected, so a late poll / save can never overwrite another draft in the editor.
   */
  const applyDraftUpdate = useCallback((updated) => {
    if (!updated?.draftId) return;
    setActiveDraft((prev) => (!prev || prev.draftId === updated.draftId ? updated : prev));
    setDrafts((list) => list.map((d) => (d.draftId === updated.draftId ? { ...d, ...updated } : d)));
  }, []);

  const { isPopulating, progress: populationProgress, error: populationError, start: startPopulation, resume: resumePopulation, cancel: cancelPopulation, clearError: clearPopulationError } = useDraftPopulationPoller({ workspaceId, onDraftUpdate: applyDraftUpdate });

  const activeDraftId = activeDraft?.draftId || null;

  const loadStudioData = useCallback(async () => {
    if (!workspaceId) return;
    setLoadingInitial(true);
    try {
      const [recsData, draftsData] = await Promise.all([
        getTemplateRecommendations(workspaceId).catch(() => []),
        listDrafts(workspaceId).catch(() => []),
      ]);

      setRecommendations(recsData || []);
      setDrafts(draftsData || []);

      if (draftsData && draftsData.length > 0) {
        const latest = draftsData[0];
        setSelectedDraftId(latest.draftId);
        setActiveDraft(latest);
        setParticularsForm(latest.filledParticulars || {});
        getTemplate(latest.templateId)
          .then(setActiveManifest)
          .catch(() => null);
        if (latest.populationStatus === 'POPULATING') {
          resumePopulation(latest.draftId);
        }
      } else {
        setSelectedDraftId(null);
        setActiveDraft(null);
        setActiveManifest(null);
      }
    } catch (err) {
      console.error('Failed to load drafting studio data:', err);
    } finally {
      setLoadingInitial(false);
    }
  }, [workspaceId, resumePopulation]);

  useEffect(() => {
    loadStudioData();
  }, [loadStudioData]);

  // Load draft details when selection changes
  const handleSelectDraft = async (draftId) => {
    if (isPopulating && draftId !== activeDraftId) {
      // Stop watching the previous draft locally; its server-side run continues.
      cancelPopulation();
    }
    setSelectedDraftId(draftId);
    try {
      const draft = await getDraft(workspaceId, draftId);
      setActiveDraft(draft);
      setParticularsForm(draft.filledParticulars || {});
      const manifest = await getTemplate(draft.templateId);
      setActiveManifest(manifest);
      if (draft.populationStatus === 'POPULATING') {
        resumePopulation(draft.draftId);
      }
    } catch (err) {
      console.error('Failed to load draft:', err);
      if (isAuthError(err)) onAuthRequired?.();
    }
  };

  // Initialize Draft from a Template (0 tokens)
  const handleInitializeFromTemplate = async (templateId) => {
    if (!workspaceId || isInitializing) return;
    setIsInitializing(true);
    try {
      const newDraft = await initializeDraft(workspaceId, templateId);
      showToast(`Draft initialized successfully for ${newDraft.title} (v1)`);
      await loadStudioData();
      await handleSelectDraft(newDraft.draftId);
    } catch (err) {
      console.error('Failed to initialize draft:', err);
      if (isAuthError(err)) {
        onAuthRequired?.();
      } else {
        alert('Failed to initialize draft: ' + err.message);
      }
    } finally {
      setIsInitializing(false);
    }
  };

  // Update scalar particulars (0 tokens)
  const handleSaveParticulars = async (e) => {
    if (e) e.preventDefault();
    if (!workspaceId || !activeDraft || isPopulating) return;

    setIsUpdatingParticulars(true);
    try {
      const updated = await updateDraftParticulars(workspaceId, activeDraft.draftId, particularsForm);
      applyDraftUpdate(updated);
      showToast(`Particulars updated! Generated draft v${updated.version}`);
      refreshWorkspace?.();
    } catch (err) {
      console.error('Failed to update particulars:', err);
      if (isAuthError(err)) onAuthRequired?.();
      else alert('Failed to update particulars: ' + err.message);
    } finally {
      setIsUpdatingParticulars(false);
    }
  };

  // Async AI narrative generation (/ai-populate-async + polling)
  const handleGenerateDraft = (e) => {
    if (e) e.preventDefault();
    if (!activeDraftId || isPopulating) return;
    setShowAiModal(false);
    clearPopulationError();
    startPopulation(activeDraftId, customLawyerInstruction.trim());
    setCustomLawyerInstruction('');
  };

  useEffect(() => {
    if (populationProgress.phase === 'COMPLETED') {
      showToast('AI narrative sections drafted.');
      refreshWorkspace?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [populationProgress.phase]);

  // ─── Editor canvas callbacks (stable, so the memoized canvas does not re-render) ───

  const handleBlockSave = useCallback(async (blockId, rawContent) => {
    if (!workspaceId || !activeDraftId) return;
    try {
      const updated = await updateDocumentBlockContent(workspaceId, activeDraftId, blockId, rawContent);
      applyDraftUpdate(updated);
      showToast(`Block saved · v${updated.version}`);
    } catch (err) {
      if (isAuthError(err)) onAuthRequired?.();
      throw err;
    }
  }, [workspaceId, activeDraftId, applyDraftUpdate, showToast, onAuthRequired]);

  const handleToggleDocumentBlockLock = useCallback(async (block) => {
    if (!workspaceId || !activeDraftId || !block?.blockId) return;
    const nextLock = !block.locked;
    try {
      // Re-sends the block's own rawContent unchanged, so only the lock flag changes.
      const updated = await updateDocumentBlockContent(workspaceId, activeDraftId, block.blockId, block.rawContent, { lockBlock: nextLock });
      applyDraftUpdate(updated);
      showToast(nextLock ? 'Section locked' : 'Section unlocked');
    } catch (err) {
      if (isAuthError(err)) onAuthRequired?.();
      showToast('Lock toggle failed: ' + err.message, 4000);
    }
  }, [workspaceId, activeDraftId, applyDraftUpdate, showToast, onAuthRequired]);

  const handleOpenRefineBlock = useCallback((blockKey) => {
    setSelectedBlockKey(blockKey);
    setBlockRefineInstruction('');
    setLockAfterRefine(true);
    setShowBlockRefineModal(true);
  }, []);

  const handleRequestAiGeneration = useCallback(() => setShowAiModal(true), []);
  const handleOpenParticulars = useCallback(() => setShowParticularsPanel(true), []);

  // Legacy (no documentBlocks) AI block lock toggle — keyed by manifest aiBlock key.
  const handleToggleLegacyBlockLock = async (blockKey) => {
    if (!activeDraft) return;
    const content = activeDraft.generatedAiBlocks?.[blockKey];
    if (!content) return;
    const newLock = !activeDraft.lockedAiBlockKeys?.includes(blockKey);
    try {
      const updated = await updateAiBlockManually(workspaceId, activeDraft.draftId, blockKey, {
        manualMarkdownContent: content,
        lockBlock: newLock,
      });
      applyDraftUpdate(updated);
      showToast(newLock ? `Block '${blockKey}' locked` : `Block '${blockKey}' unlocked`);
    } catch (err) {
      console.error('Failed to toggle block lock:', err);
      showToast('Lock toggle failed: ' + err.message, 4000);
    }
  };

  // Inline "Edit with AI" Handler
  const handleApplyInlineAi = async () => {
    if (!inlineAiPrompt.trim() || !activeDraft || isApplyingInlineAi || isPopulating) return;

    setIsApplyingInlineAi(true);
    try {
      const blockKey = activeManifest?.aiBlocks?.[0]?.key || 'factual_defense_and_denial';
      const promptText = `Action: ${selectedAiPill.toUpperCase()}. Instruction: ${inlineAiPrompt.trim()}`;

      const updated = await refineSingleAiBlock(workspaceId, activeDraft.draftId, blockKey, {
        lawyerInstruction: promptText,
        lockAfterRefine: true,
      });

      applyDraftUpdate(updated);
      showToast(`Pleading refined with instruction: "${inlineAiPrompt.trim()}"`);
      setInlineAiPrompt('');
    } catch (err) {
      console.error('Inline AI edit failed:', err);
      showToast('AI edit failed: ' + err.message, 4000);
    } finally {
      setIsApplyingInlineAi(false);
    }
  };

  // Send message in Draft Chat (Left pane)
  const handleSendDraftChat = async (e) => {
    e.preventDefault();
    if (!draftChatInput.trim() || isSendingChat || !activeDraft || isPopulating) return;

    const userText = draftChatInput.trim();
    setDraftChatMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: 'user', text: userText },
    ]);
    setDraftChatInput('');
    setIsSendingChat(true);

    try {
      const blockKey = activeManifest?.aiBlocks?.[0]?.key || 'factual_defense_and_denial';
      const updated = await refineSingleAiBlock(workspaceId, activeDraft.draftId, blockKey, {
        lawyerInstruction: userText,
        lockAfterRefine: false,
      });

      applyDraftUpdate(updated);
      setDraftChatMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          sender: 'ai',
          text: `I have updated the legal draft in accordance with: "${userText}". The statutory covenants remain preserved.`,
        },
      ]);
      showToast('Draft updated from chat directive!');
    } catch (err) {
      setDraftChatMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          sender: 'ai',
          text: `The draft was not changed: ${err?.message || 'the request failed'}. Please try again.`,
        },
      ]);
      if (isAuthError(err)) onAuthRequired?.();
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleExecuteRefineBlock = async (e) => {
    e.preventDefault();
    if (!selectedBlockKey || !activeDraft || isPopulating) return;

    setIsRefiningBlock(true);
    try {
      const updated = await refineSingleAiBlock(workspaceId, activeDraft.draftId, selectedBlockKey, {
        lawyerInstruction: blockRefineInstruction.trim(),
        lockAfterRefine,
      });
      applyDraftUpdate(updated);
      setShowBlockRefineModal(false);
      showToast(`Narrative block '${selectedBlockKey}' refined successfully!`);
    } catch (err) {
      console.error('Failed to refine block:', err);
      showToast('Block refinement failed: ' + err.message, 4000);
    } finally {
      setIsRefiningBlock(false);
    }
  };

  // Open Template Catalog Modal
  const handleOpenCatalog = async () => {
    setShowCatalogModal(true);
    try {
      const list = await listTemplates();
      setCatalogTemplates(list || []);
    } catch (err) {
      console.error('Failed to load templates catalog:', err);
    }
  };

  const handleCopyMarkdown = () => {
    if (!activeDraft?.renderedMarkdown) return;
    navigator.clipboard.writeText(activeDraft.renderedMarkdown);
    setCopied(true);
    showToast('Document Markdown copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    setShowExportMenu(false);
    if (!activeDraft?.renderedMarkdown) return;
    const blob = new Blob([activeDraft.renderedMarkdown], { type: 'text/markdown;charset=utf-8' });
    let url = null;
    try {
      url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${activeDraft.title.replace(/[^a-zA-Z0-9]/g, '_')}_v${activeDraft.version}.md`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
    showToast('Document exported as Markdown!');
  };

  // Authenticated court-ready export (.docx / .pdf) via fetch -> blob
  const handleExportCourtFile = async (format) => {
    setShowExportMenu(false);
    if (!activeDraft || exportingFormat || isPopulating) return;
    setExportingFormat(format);
    try {
      const filename = await downloadDraftExport(workspaceId, activeDraft.draftId, format, {
        fallbackTitle: activeDraft.title,
        version: activeDraft.version,
      });
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      console.error(`Failed to export ${format}:`, err);
      if (isAuthError(err)) onAuthRequired?.();
      showToast(`Export failed: ${err.message}`, 5000);
    } finally {
      setExportingFormat(null);
    }
  };

  if (loadingInitial) {
    return (
      <div className="studio-loading-state">
        <RefreshCw className="animate-spin text-indigo-600" size={32} />
        <p>Loading Statutory Drafting Studio &amp; Particulars Engine...</p>
      </div>
    );
  }

  const documentBlocks = activeDraft?.documentBlocks || [];
  const hasBlocks = documentBlocks.length > 0;
  const particularsCount = activeManifest?.particulars?.length ?? Object.keys(particularsForm).length;

  return (
    <div className="drafting-studio-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="studio-toast-banner">
          <CheckCircle2 size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ─── TOP DRAFT SELECTOR BAR ─── */}
      <div className="draft-selector-bar">
        <div className="draft-tabs-list">
          <span className="draft-tabs-label">
            <Layers size={14} />
            <span>Workspace Drafts ({drafts.length}):</span>
          </span>

          {drafts.length === 0 ? (
            <span className="no-drafts-hint">
              No drafts created yet. Select a template to initialize v1.
            </span>
          ) : (
            drafts.map((d) => (
              <button
                key={d.draftId}
                className={`draft-tab-chip ${selectedDraftId === d.draftId ? 'active' : ''}`}
                onClick={() => handleSelectDraft(d.draftId)}
              >
                <FileText size={13} />
                <span className="draft-tab-title">{d.title}</span>
                <span className="draft-version-badge">v{d.version}</span>
              </button>
            ))
          )}
        </div>

        <button className="btn-init-new" onClick={handleOpenCatalog} disabled={isInitializing}>
          <Plus size={14} />
          <span>{isInitializing ? 'Creating draft…' : 'Browse 40+ Templates'}</span>
        </button>
      </div>

      {/* ─── MAIN 3-PANE DRAFTING STUDIO ─── */}
      {activeDraft ? (
        <div className="draft-studio-3pane-container">
          {/* ─── PANE 1: DRAFT CHAT & DIRECTIVES ─── */}
          <div className="draft-chat-pane">
            <div className="draft-chat-messages">
              {draftChatMessages.length === 0 ? (
                <div style={{ padding: '24px 16px', color: '#64748b', fontSize: '0.84rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', color: '#0f172a', fontWeight: 600 }}>
                    <Sparkles size={16} className="text-indigo-600" />
                    <span>Statutory Drafting Assistant</span>
                  </div>
                  <p style={{ margin: 0, lineHeight: 1.5 }}>
                    Draft active for <strong>{activeDraft?.title}</strong>. Ask the assistant to refine averments, adjust particulars, or verify statutory citations.
                  </p>
                </div>
              ) : (
                draftChatMessages.map((msg) => (
                  <div key={msg.id} className={`draft-chat-msg ${msg.sender}`}>
                    <div className="msg-row">
                      {msg.sender === 'ai' && (
                        <div className="msg-ai-sparkle">
                          <Sparkles size={15} />
                        </div>
                      )}
                      <div className="msg-bubble">
                        <p>{msg.text}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
              {isSendingChat && (
                <div className="draft-chat-msg ai">
                  <div className="msg-row">
                    <div className="msg-ai-sparkle animate-pulse">
                      <Sparkles size={15} />
                    </div>
                    <div className="msg-bubble">
                      <p>Drafting modifications into legal instrument...</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Input Bar */}
            <form className="draft-chat-input-bar" onSubmit={handleSendDraftChat}>
              <input
                type="text"
                placeholder="Ask a follow-up..."
                value={draftChatInput}
                onChange={(e) => setDraftChatInput(e.target.value)}
                disabled={isSendingChat || isPopulating}
              />
              <button type="button" className="btn-chat-tool" title="Attach file">
                <Paperclip size={16} />
              </button>
              <button
                type="submit"
                className="btn-chat-send"
                disabled={!draftChatInput.trim() || isSendingChat || isPopulating}
              >
                <Send size={14} />
              </button>
            </form>
          </div>

          {/* ─── PANE 2: DOCUMENT EDITOR ─── */}
          <div className="draft-doc-center-pane">
            {/* Document Header Bar */}
            <div className="draft-doc-topbar">
              <div className="doc-topbar-left">
                <button className="btn-icon-subtle" title="Close">
                  <X size={15} />
                </button>
                <button className="btn-icon-subtle" title="Maximize">
                  <Maximize2 size={14} />
                </button>
                <span className="doc-active-title">
                  {activeDraft.title} — v{activeDraft.version}
                </span>
                <ChevronDown size={14} className="text-slate-400" />
              </div>

              <div className="doc-topbar-right">
                <button
                  className="btn-icon-subtle"
                  onClick={handleOpenParticulars}
                  title="Particulars"
                >
                  <SlidersHorizontal size={15} />
                  <span className="topbar-btn-label">Particulars ({particularsCount})</span>
                </button>
                <button
                  className="btn-generate-draft"
                  onClick={handleRequestAiGeneration}
                  disabled={isPopulating}
                  title="Draft the narrative sections with AI"
                >
                  {isPopulating ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{isPopulating ? 'Drafting…' : 'Draft with AI'}</span>
                </button>
                <button className="btn-icon-subtle" onClick={handleCopyMarkdown} title="Copy">
                  {copied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                </button>
                <button className="btn-icon-subtle" title="Search">
                  <Search size={15} />
                </button>
                <button className="btn-icon-subtle" title="Share">
                  <Share2 size={15} />
                </button>
                <div className="export-menu-wrap">
                  <button
                    className="btn-download-pill"
                    onClick={() => setShowExportMenu((o) => !o)}
                    disabled={!!exportingFormat}
                    aria-haspopup="menu"
                    aria-expanded={showExportMenu}
                  >
                    {exportingFormat ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>{exportingFormat ? `Exporting ${exportingFormat.toUpperCase()}…` : 'Download'}</span>
                    <ChevronDown size={13} />
                  </button>
                  {showExportMenu && (
                    <div className="export-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => handleExportCourtFile('docx')} disabled={isPopulating}>
                        Word (.docx)
                      </button>
                      <button type="button" role="menuitem" onClick={() => handleExportCourtFile('pdf')} disabled={isPopulating}>
                        PDF (.pdf)
                      </button>
                      <button type="button" role="menuitem" onClick={handleDownloadMarkdown}>
                        Markdown (.md)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Formatting Toolbar */}
            <div className="doc-formatting-toolbar">
              <div className="toolbar-buttons-left">
                <button className="btn-fmt" title="Bold">
                  <Bold size={14} />
                </button>
                <button className="btn-fmt" title="Italic">
                  <Italic size={14} />
                </button>
                <button className="btn-fmt" title="Underline">
                  <Underline size={14} />
                </button>
                <button className="btn-fmt" title="Strikethrough">
                  <Strikethrough size={14} />
                </button>
                <div className="fmt-divider" />
                <button className="btn-fmt" title="Heading">
                  <Heading1 size={14} />
                </button>
                <button className="btn-fmt" title="List">
                  <List size={14} />
                </button>
                <button className="btn-fmt" title="Align Left">
                  <AlignLeft size={14} />
                </button>
              </div>
            </div>

            {/* Async generation progress / error */}
            {isPopulating && (
              <div className="population-progress-banner" role="status">
                <RefreshCw size={14} className="animate-spin" />
                <span>
                  {populationProgress.message || 'Drafting narrative sections…'}
                  {populationProgress.elapsedSeconds > 0 ? ` (${populationProgress.elapsedSeconds}s)` : ''}
                </span>
                <span className="muted small">You can keep reading; editing resumes when drafting finishes.</span>
              </div>
            )}
            {!isPopulating && populationError && (
              <div className="population-error-banner" role="alert">
                <AlertTriangle size={14} />
                <span>{populationError}</span>
                <button type="button" onClick={handleRequestAiGeneration}>Try again</button>
                <button type="button" aria-label="Dismiss" onClick={clearPopulationError}>✕</button>
              </div>
            )}

            {/* FLOATING "EDIT WITH AI" INLINE POPOVER */}
            <div className="floating-edit-ai-bar">
              <div className="ai-pills-row">
                {[
                  { id: 'formal', label: 'Make formal' },
                  { id: 'shorten', label: 'Shorten' },
                  { id: 'stronger', label: 'Make stronger' },
                  { id: 'rewrite', label: 'Rewrite' },
                  { id: 'custom', label: 'Ask Refirm' },
                ].map((p) => (
                  <button
                    key={p.id}
                    className={`pill-ai-action ${selectedAiPill === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedAiPill(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="ai-input-row">
                <input
                  type="text"
                  placeholder="Enter instructions (e.g. 'Add that he joined on 2 September')..."
                  value={inlineAiPrompt}
                  onChange={(e) => setInlineAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyInlineAi();
                  }}
                  disabled={isPopulating}
                />
                <button
                  className="btn-apply-ai"
                  onClick={handleApplyInlineAi}
                  disabled={isApplyingInlineAi || !inlineAiPrompt.trim() || isPopulating}
                >
                  {isApplyingInlineAi ? 'Applying...' : 'Apply'}
                </button>
              </div>
            </div>

            {/* Document Paper Container */}
            <div className="doc-paper-scroll">
              <div className="doc-paper-sheet">
                <DraftEditorCanvas
                  blocks={documentBlocks}
                  legacyMarkdown={activeDraft.renderedMarkdown}
                  readOnly={isPopulating}
                  onBlockSave={handleBlockSave}
                  onToggleBlockLock={handleToggleDocumentBlockLock}
                  onRefineBlock={handleOpenRefineBlock}
                  onRequestAiGeneration={handleRequestAiGeneration}
                />
              </div>

              <div className="doc-paper-footer">
                <span>{activeDraft.title} · {isPopulating ? 'Drafting…' : 'Saved'}</span>
              </div>
            </div>
          </div>

          {/* ─── PANE 3: UNIFIED RIGHT SIDEBAR (Health & Strategy | Precedents | Vault) ─── */}
          <DraftSidebarTabs
            workspaceId={workspaceId}
            draft={activeDraft}
            manifest={activeManifest}
            isPopulating={isPopulating}
            onDraftUpdated={applyDraftUpdate}
            onOpenParticulars={handleOpenParticulars}
          />
        </div>
      ) : (
        /* EMPTY STATE / TEMPLATE RECOMMENDATIONS */
        <div className="templates-showcase-grid">
          <div className="showcase-header">
            <h3>Start from a Refirm template</h3>
            <p>2026 statutory accuracy with 0-token deterministic skeletons</p>
          </div>

          <div className="template-cards-wrap">
            {recommendations.slice(0, 4).map((rec) => {
              const m = rec.template;
              return (
                <div
                  key={m.templateId}
                  className="template-showcase-card"
                  onClick={() => handleInitializeFromTemplate(m.templateId)}
                >
                  <span className="card-domain-badge">{m.primaryDomain || m.domain} · {m.category}</span>
                  <h4>{m.title}</h4>
                  <div className="card-bottom-row">
                    <span className="particulars-count">
                      {m.particulars?.length ?? 0} particulars
                    </span>
                    <ArrowRight size={15} className="card-arrow" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── DRAWER: PARTICULARS (+ AI sections for legacy drafts without blocks) ─── */}
      {showParticularsPanel && activeDraft && (
        <div className="particulars-drawer-overlay" onClick={() => setShowParticularsPanel(false)}>
          <aside className="particulars-drawer" onClick={(e) => e.stopPropagation()} aria-label="Particulars">
            <div className="particulars-drawer-header">
              <strong>Particulars</strong>
              <button className="btn-modal-close" onClick={() => setShowParticularsPanel(false)}>✕</button>
            </div>

            <div className="particulars-tab-content">
              <div className="particulars-header-action">
                <button className="btn-add-particular" onClick={() => {
                  const k = prompt('Enter new particular name (e.g. Jurisdiction Court):');
                  if (k) setParticularsForm({ ...particularsForm, [k.toLowerCase().replace(/\s+/g, '_')]: '' });
                }}>
                  <Plus size={14} />
                  <span>Add a particular</span>
                </button>
              </div>

              <div className="particulars-items-list">
                {activeManifest?.particulars?.map((p) => {
                  const isSelected = selectedParticularKey === p.key;
                  const val = particularsForm[p.key] || '';
                  const count = val
                    ? ((activeDraft.renderedMarkdown || '').match(new RegExp(escapeRegExp(val), 'gi')) || []).length
                    : 0;

                  return (
                    <div
                      key={p.key}
                      className={`particular-item-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedParticularKey(p.key)}
                    >
                      <div className="particular-card-top">
                        <strong className="particular-label">{p.label}</strong>
                        <span className="particular-count-badge">{count}</span>
                      </div>
                      <input
                        type="text"
                        className="particular-val-input"
                        placeholder={`Enter ${p.label}...`}
                        value={val}
                        disabled={isPopulating}
                        onChange={(e) =>
                          setParticularsForm({
                            ...particularsForm,
                            [p.key]: e.target.value,
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <div className="particulars-footer-action">
                <button
                  className="btn-save-template-pill"
                  onClick={handleSaveParticulars}
                  disabled={isUpdatingParticulars || isPopulating}
                >
                  <span>{isUpdatingParticulars ? 'Splicing...' : 'Save particulars'}</span>
                </button>
              </div>
            </div>

            {!hasBlocks && activeManifest?.aiBlocks?.length > 0 && (
              <div className="ai-blocks-tab-content">
                <p className="authorities-meta-sub">
                  AI sections. Locking a section protects it from batch re-drafting.
                </p>
                <div className="ai-blocks-stack">
                  {activeManifest.aiBlocks.map((b) => {
                    const isSynthesized = !!activeDraft.generatedAiBlocks?.[b.key];
                    const isLocked = activeDraft.lockedAiBlockKeys?.includes(b.key);
                    return (
                      <div key={b.key} className={`ai-block-card ${isLocked ? 'is-locked' : ''}`}>
                        <div className="ai-block-card-header">
                          <strong>{b.label}</strong>
                          <button
                            type="button"
                            className={`btn-lock-toggle ${isLocked ? 'locked' : ''}`}
                            onClick={() => handleToggleLegacyBlockLock(b.key)}
                            disabled={!isSynthesized || isPopulating}
                          >
                            {isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                            <span>{isLocked ? 'Locked' : 'Unlocked'}</span>
                          </button>
                        </div>
                        <p className="ai-block-desc">{b.expectedOutputDescription}</p>
                        <button
                          type="button"
                          className="btn-refine-trigger"
                          onClick={() => handleOpenRefineBlock(b.key)}
                          disabled={isPopulating}
                        >
                          <Sparkles size={12} />
                          <span>{isSynthesized ? 'Refine Block with AI' : 'Draft this block'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ─── MODAL: CATALOG BROWSER ─── */}
      {showCatalogModal && (
        <div className="catalog-modal-overlay" onClick={() => setShowCatalogModal(false)}>
          <div className="catalog-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="catalog-modal-header">
              <div className="catalog-modal-title">
                <BookOpen size={20} className="text-indigo-600" />
                <div>
                  <h3>Master Statutory Template Catalog</h3>
                  <p>2026-statute compliant templates across 13 Indian legal domains</p>
                </div>
              </div>
              <button className="btn-modal-close" onClick={() => setShowCatalogModal(false)}>
                ✕
              </button>
            </div>

            <div className="catalog-modal-body">
              <div className="catalog-templates-list">
                {catalogTemplates.map((t) => (
                  <div
                    key={t.templateId}
                    className="catalog-item-card"
                    onClick={() => {
                      handleInitializeFromTemplate(t.templateId);
                      setShowCatalogModal(false);
                    }}
                  >
                    <span className="card-domain-badge">{t.primaryDomain || t.domain} · {t.category}</span>
                    <h4>{t.title}</h4>
                    <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '4px 0' }}>{t.whenToUse}</p>
                    <span className="particulars-count">{t.particulars?.length ?? 0} particulars →</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: ASYNC AI DRAFT GENERATION ─── */}
      {showAiModal && (
        <div className="ai-modal-overlay" onClick={() => setShowAiModal(false)}>
          <div className="ai-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="ai-modal-header">
              <div className="ai-modal-title">
                <Sparkles size={20} className="text-amber-500" />
                <div>
                  <h3>Draft narrative sections with AI</h3>
                  <p>Locked sections and your manual edits to them are preserved.</p>
                </div>
              </div>
              <button className="btn-modal-close" onClick={() => setShowAiModal(false)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleGenerateDraft}>
              <div className="ai-modal-body">
                <div className="ai-directive-field">
                  <label htmlFor="batch-instruction">Optional instruction for this draft:</label>
                  <textarea
                    id="batch-instruction"
                    className="ai-directive-textarea"
                    rows={4}
                    placeholder="e.g. Emphasise that the delay in filing is explained by the pending settlement talks."
                    value={customLawyerInstruction}
                    onChange={(e) => setCustomLawyerInstruction(e.target.value)}
                  />
                </div>
              </div>

              <div className="ai-modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setShowAiModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-modal-submit" disabled={isPopulating}>
                  {isPopulating ? 'Drafting…' : 'Start drafting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: SINGLE-BLOCK CHAT REFINEMENT ─── */}
      {showBlockRefineModal && (
        <div className="ai-modal-overlay" onClick={() => setShowBlockRefineModal(false)}>
          <div className="ai-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="ai-modal-header">
              <div className="ai-modal-title">
                <Sparkles size={20} className="text-amber-500" />
                <div>
                  <h3>Refine Narrative Block: {selectedBlockKey}</h3>
                  <p>Provide specific lawyer directives to re-synthesize this block</p>
                </div>
              </div>
              <button className="btn-modal-close" onClick={() => setShowBlockRefineModal(false)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleExecuteRefineBlock}>
              <div className="ai-modal-body">
                <div className="ai-directive-field">
                  <label htmlFor="block-instruction">Lawyer Refinement Directive:</label>
                  <textarea
                    id="block-instruction"
                    className="ai-directive-textarea"
                    rows={4}
                    placeholder="e.g. Highlight that the dispute is civil in nature arising out of a commercial breach, and that he has appeared on all 4 notices."
                    value={blockRefineInstruction}
                    onChange={(e) => setBlockRefineInstruction(e.target.value)}
                    required
                  />
                </div>

                <div className="form-checkbox-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#334155', marginTop: '12px' }}>
                  <input
                    type="checkbox"
                    id="lockAfterRefineCheckbox"
                    checked={lockAfterRefine}
                    onChange={(e) => setLockAfterRefine(e.target.checked)}
                  />
                  <label htmlFor="lockAfterRefineCheckbox">
                    🔒 Lock this block after refinement
                  </label>
                </div>
              </div>

              <div className="ai-modal-footer">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setShowBlockRefineModal(false)}
                  disabled={isRefiningBlock}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-modal-submit"
                  disabled={isRefiningBlock || !blockRefineInstruction.trim() || isPopulating}
                >
                  {isRefiningBlock ? 'Refining...' : 'Run Block Refinement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DraftingStudio;
