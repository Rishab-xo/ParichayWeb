import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Copy,
  FileText,
  Network,
  RefreshCw,
} from 'lucide-react';
import { getPublicAuthorityDrawer } from '../services/judgmentApi';
import JudgmentFullTextPagesView from '../components/JudgmentFullTextPagesView';
import JudgmentIracBriefView from '../components/JudgmentIracBriefView';
import RelatedJudgmentsPanel from '../components/RelatedJudgmentsPanel';
import '../styles/JudgmentsPage.css';

/**
 * Dedicated full-page Judgment Reader (/judgments/:authorityId) pairing a spacious paper reader
 * on the left with a sticky Related Authorities & IRAC Brief inspector rail on the right.
 */
export const JudgmentReaderPage = () => {
  const { authorityId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const decodedAuthorityId = authorityId ? decodeURIComponent(authorityId) : '';
  const routePendingAnchor = location.state?.pendingAnchor || null;
  const fromSearch = location.state?.fromSearch || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [drawerData, setDrawerData] = useState(null);
  const [pendingAnchor, setPendingAnchor] = useState(routePendingAnchor);
  const [sideTab, setSideTab] = useState('RELATED'); // 'RELATED' | 'IRAC'
  const [toastMsg, setToastMsg] = useState(null);

  const requestIdRef = useRef(0);
  const relatedCacheRef = useRef(new Map());

  const showToast = (msg, duration = 2800) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), duration);
  };

  const loadJudgment = useCallback(async () => {
    if (!decodedAuthorityId) {
      setError('No authority ID specified.');
      setLoading(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const data = await getPublicAuthorityDrawer(decodedAuthorityId);
      if (reqId !== requestIdRef.current) return;
      setDrawerData(data);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error('Failed to load judgment reader:', err);
      setError(err?.message || 'Could not load judgment authority from Cloudflare R2.');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [decodedAuthorityId]);

  useEffect(() => {
    setPendingAnchor(routePendingAnchor);
    loadJudgment();
  }, [decodedAuthorityId, location.key, routePendingAnchor, loadJudgment]);

  const handleOpenRelatedAuthority = (targetAuthorityId, nextAnchor = null) => {
    if (!targetAuthorityId) return;
    navigate(`/judgments/${encodeURIComponent(targetAuthorityId)}`, {
      state: {
        pendingAnchor: nextAnchor ? { ...nextAnchor } : null,
        fromSearch,
      },
    });
  };

  const handleJumpInCurrentJudgment = (nextAnchor = null) => {
    setPendingAnchor(nextAnchor ? { ...nextAnchor } : null);
  };

  const handleCopy = (text, message) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToast(message);
  };

  return (
    <div className="judgment-reader-page-wrapper">
      <div className="judgment-reader-shell">
        {/* ─── TOP NAVIGATION & HEADER ─── */}
        <div className="judgment-reader-topbar">
          <div className="judgment-reader-nav-group">
            <button
              type="button"
              className="drawer-back-btn"
              onClick={() => navigate(`/judgments${fromSearch || ''}`)}
            >
              <ArrowLeft size={14} />
              <span>Back to Judgments Library</span>
            </button>
            <span className="drawer-badge">Cloudflare R2 Full-Text Reader</span>
          </div>

          <div className="judgment-reader-actions">
            {drawerData?.primaryCitation && (
              <button
                type="button"
                className="btn-modal-action-subtle"
                onClick={() =>
                  handleCopy(drawerData.primaryCitation, `Copied citation: ${drawerData.primaryCitation}`)
                }
              >
                <Copy size={13} />
                <span>Copy Citation</span>
              </button>
            )}
            {drawerData?.iracBrief?.ratioDecidendi && (
              <button
                type="button"
                className="btn-modal-action-subtle"
                onClick={() =>
                  handleCopy(drawerData.iracBrief.ratioDecidendi, 'Copied Ratio Decidendi to clipboard')
                }
              >
                <span>Copy Ratio</span>
              </button>
            )}
          </div>
        </div>

        <header className="judgment-reader-header">
          <h1>{drawerData?.caseTitle || (loading ? 'Loading Judgment Authority...' : decodedAuthorityId)}</h1>
          {(drawerData?.primaryCitation || drawerData?.equivalentCitations?.length > 0) && (
            <div className="drawer-cites-row">
              {drawerData?.primaryCitation && (
                <span className="drawer-cite">{drawerData.primaryCitation}</span>
              )}
              {drawerData?.equivalentCitations?.map((ec, idx) => (
                <span key={idx} className="drawer-equiv-tag">
                  {ec}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* ─── MAIN 2-COLUMN WORKBENCH ─── */}
        {loading ? (
          <div className="drawer-loading">
            <RefreshCw className="animate-spin" size={24} />
            <span>Streaming judgment pages from Cloudflare R2...</span>
          </div>
        ) : error ? (
          <div className="drawer-error-box" role="alert">
            <AlertTriangle size={24} className="search-error-icon" />
            <p className="drawer-error-title">Unable to load judgment authority</p>
            <p className="drawer-error-msg">{error}</p>
            <button
              type="button"
              className="btn-modal-action-subtle"
              onClick={loadJudgment}
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="judgment-reader-grid">
            {/* LEFT: Spacious Full-Text Paper Reader */}
            <section className="judgment-reader-paper-col" aria-label="Judgment full text">
              <div className="judgment-reader-section-label">
                <BookOpen size={14} />
                <span>Full Judgment Text ({drawerData?.fullTextPages?.length || 0} Pages)</span>
              </div>
              <JudgmentFullTextPagesView
                fullTextPages={drawerData?.fullTextPages}
                pendingAnchor={pendingAnchor}
              />
            </section>

            {/* RIGHT: Sticky Citations & IRAC Brief Rail */}
            <aside className="judgment-reader-rail" aria-label="Citation network and IRAC brief">
              <div className="drawer-tabs judgment-rail-tabs">
                <button
                  type="button"
                  className={`drawer-tab-btn ${sideTab === 'RELATED' ? 'active' : ''}`}
                  onClick={() => setSideTab('RELATED')}
                >
                  <Network size={13} />
                  <span>Related Authorities</span>
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${sideTab === 'IRAC' ? 'active' : ''}`}
                  onClick={() => setSideTab('IRAC')}
                >
                  <FileText size={13} />
                  <span>IRAC Brief</span>
                </button>
              </div>

              <div className="judgment-reader-rail-body">
                {sideTab === 'RELATED' ? (
                  <RelatedJudgmentsPanel
                    authorityId={decodedAuthorityId}
                    currentAuthorityTitle={drawerData?.caseTitle}
                    cacheRef={relatedCacheRef}
                    onOpenAuthority={handleOpenRelatedAuthority}
                    onJumpInCurrentJudgment={handleJumpInCurrentJudgment}
                  />
                ) : (
                  <JudgmentIracBriefView iracBrief={drawerData?.iracBrief} />
                )}
              </div>
            </aside>
          </div>
        )}
      </div>

      {toastMsg && <div className="toast-popup">{toastMsg}</div>}
    </div>
  );
};

export default JudgmentReaderPage;

