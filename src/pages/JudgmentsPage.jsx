import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Scale,
  Copy,
  Check,
  FileText,
  Sparkles,
  RefreshCw,
  X,
  Layers,
  ShieldCheck,
  Building,
  Calendar,
  ExternalLink,
  Info,
  AlertTriangle,
} from 'lucide-react';
import {
  getJudgmentTopics,
  getTopicDetail,
  searchJudgments,
} from '../services/judgmentApi';
import '../styles/JudgmentsPage.css';

// ─── EXTENSIBLE COURT REGISTRY ───
// For now Supreme Court is active (35,415 judgments in Neon + R2).
// High Courts are structured so Wave 2 ETL can be enabled immediately.
const COURT_REGISTRY = [
  { code: 'SC', name: 'Supreme Court of India', shortName: 'Supreme Court', count: 35415, active: true },
  { code: 'BOM_HC', name: 'High Court of Bombay', shortName: 'Bombay HC', count: 0, active: false },
  { code: 'DEL_HC', name: 'High Court of Delhi', shortName: 'Delhi HC', count: 0, active: false },
  { code: 'ALL_HC', name: 'High Court of Allahabad', shortName: 'Allahabad HC', count: 0, active: false },
  { code: 'CAL_HC', name: 'High Court of Calcutta', shortName: 'Calcutta HC', count: 0, active: false },
  { code: 'MAD_HC', name: 'High Court of Madras', shortName: 'Madras HC', count: 0, active: false },
  { code: 'KAR_HC', name: 'High Court of Karnataka', shortName: 'Karnataka HC', count: 0, active: false },
  { code: 'GUJ_HC', name: 'High Court of Gujarat', shortName: 'Gujarat HC', count: 0, active: false },
  { code: 'PH_HC', name: 'High Court of Punjab & Haryana', shortName: 'Punjab & Haryana HC', count: 0, active: false },
];

// ─── SUBSTANTIVE LEGAL DOMAINS (FROM NEON DB METADATA) ───
const DOMAIN_OPTIONS = [
  { id: 'ALL', label: 'All Domains', count: 35415 },
  { id: 'CRIMINAL', label: 'Criminal Law', count: 7686 },
  { id: 'CIVIL_PROPERTY', label: 'Civil & Property', count: 7405 },
  { id: 'CONSTITUTIONAL', label: 'Constitutional', count: 5575 },
  { id: 'EMPLOYMENT', label: 'Service & Labor', count: 4876 },
  { id: 'TAXATION', label: 'Taxation & Revenue', count: 4080 },
  { id: 'CORPORATE', label: 'Corporate & Commercial', count: 1942 },
  { id: 'ENVIRONMENTAL', label: 'Environmental', count: 850 },
  { id: 'FAMILY', label: 'Family & Matrimonial', count: 758 },
  { id: 'TENANCY', label: 'Tenancy & Rent', count: 735 },
  { id: 'BANKING', label: 'Banking & IBC', count: 729 },
  { id: 'CONSUMER', label: 'Consumer Protection', count: 548 },
  { id: 'CYBER', label: 'Cyber & IT', count: 142 },
  { id: 'IP', label: 'Intellectual Property', count: 89 },
];

export const JudgmentsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Court and Domain Categorization State
  const [selectedCourt, setSelectedCourt] = useState(() => searchParams.get('court') || 'SC');
  const [selectedDomain, setSelectedDomain] = useState(() => searchParams.get('domain') || 'ALL');

  // Topics and Issues State
  const [topics, setTopics] = useState([]);
  const [activeTopicSlug, setActiveTopicSlug] = useState(() => searchParams.get('topic') || '');
  const [activeIssueFilter, setActiveIssueFilter] = useState(() => searchParams.get('issue') || 'all');
  const [topicDetail, setTopicDetail] = useState(null);

  // Search State (immediate input vs debounced API trigger)
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(() => searchParams.get('q') || '');
  const debounceTimerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);

  // Precedents Data State
  const [precedents, setPrecedents] = useState([]);
  const [totalMatches, setTotalMatches] = useState(35415);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Toast & Copied State
  const [copiedItem, setCopiedItem] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Sync URL query params so "Back to Judgments Library" from JudgmentReaderPage restores exact search state
  useEffect(() => {
    const next = new URLSearchParams();
    if (selectedCourt && selectedCourt !== 'SC') next.set('court', selectedCourt);
    if (selectedDomain && selectedDomain !== 'ALL') next.set('domain', selectedDomain);
    if (activeTopicSlug) next.set('topic', activeTopicSlug);
    if (activeIssueFilter && activeIssueFilter !== 'all') next.set('issue', activeIssueFilter);
    if (debouncedQuery.trim()) next.set('q', debouncedQuery.trim());
    setSearchParams(next, { replace: true });
  }, [selectedCourt, selectedDomain, activeTopicSlug, activeIssueFilter, debouncedQuery, setSearchParams]);

  const showToast = (msg, duration = 3000) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), duration);
  };

  // 1. Initial Load: Fetch topics metadata
  useEffect(() => {
    let mounted = true;
    async function loadTopicsList() {
      try {
        const data = await getJudgmentTopics();
        if (mounted && Array.isArray(data) && data.length > 0) {
          setTopics(data);
        }
      } catch (err) {
        console.warn('Could not load topics list from backend:', err);
      }
    }
    loadTopicsList();
    return () => {
      mounted = false;
    };
  }, []);

  const cancelPendingDebounce = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  // 2. Fetch Precedents from Database Metadata based on Court / Domain / Topic / Query
  const fetchPrecedentsList = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestSeqRef.current;

    setLoading(true);
    setError(null);
    const trimmedQuery = debouncedQuery.trim();

    try {
      // If a topic is selected, fetch topic detail with its issue pills
      if (activeTopicSlug) {
        try {
          const tDetail = await getTopicDetail(activeTopicSlug, {
            issue: activeIssueFilter !== 'all' ? activeIssueFilter : '',
            court: selectedCourt,
            q: trimmedQuery,
            limit: 30,
            signal: controller.signal,
          });
          if (reqId !== requestSeqRef.current || controller.signal.aborted) {
            return;
          }
          setTopicDetail(tDetail);
          if (tDetail?.judgments) {
            setPrecedents(tDetail.judgments);
            setTotalMatches(tDetail.judgments.length);
            return;
          }
        } catch (tErr) {
          if (tErr?.name === 'AbortError' || controller.signal.aborted) {
            throw tErr;
          }
          console.warn('Topic detail fetch notice:', tErr);
        }
      }

      // Default: Search over the full index (supports Court, Domain, Query)
      const resp = await searchJudgments({
        q: trimmedQuery,
        court: selectedCourt,
        domain: selectedDomain !== 'ALL' ? selectedDomain : '',
        topic: activeTopicSlug || '',
        issue: activeIssueFilter !== 'all' ? activeIssueFilter : '',
        limit: 30,
        signal: controller.signal,
      });

      if (reqId !== requestSeqRef.current || controller.signal.aborted) {
        return;
      }

      setPrecedents(resp?.results || []);
      setTotalMatches(resp?.totalResults || resp?.results?.length || 0);
    } catch (err) {
      if (err?.name === 'AbortError' || reqId !== requestSeqRef.current) {
        return;
      }
      console.error('Error fetching precedents:', err);
      setError(err.message || 'Could not load precedents.');
      setPrecedents([]);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [selectedCourt, selectedDomain, activeTopicSlug, activeIssueFilter, debouncedQuery]);

  useEffect(() => {
    fetchPrecedentsList();
  }, [fetchPrecedentsList]);

  useEffect(() => {
    return () => {
      cancelPendingDebounce();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [cancelPendingDebounce]);

  // 3. Debounced Search Handler (280ms)
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchInput(val);
    cancelPendingDebounce();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      setDebouncedQuery(val);
    }, 280);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      cancelPendingDebounce();
      setDebouncedQuery(searchInput);
    }
  };

  const handleClearQueryOnly = () => {
    cancelPendingDebounce();
    setSearchInput('');
    setDebouncedQuery('');
  };

  const handleClearSearch = () => {
    cancelPendingDebounce();
    setSearchInput('');
    setDebouncedQuery('');
    setActiveTopicSlug('');
    setActiveIssueFilter('all');
    setSelectedDomain('ALL');
  };

  // 4. Jurisdiction & Domain Selection Handlers
  const handleSelectCourt = (courtCode) => {
    cancelPendingDebounce();
    setDebouncedQuery(searchInput);
    setSelectedCourt(courtCode);
    setActiveTopicSlug('');
    setActiveIssueFilter('all');
  };

  const handleSelectDomain = (domainId) => {
    cancelPendingDebounce();
    setDebouncedQuery(searchInput);
    setSelectedDomain(domainId);
    setActiveTopicSlug('');
    setActiveIssueFilter('all');
  };

  const handleSelectTopic = (slug) => {
    cancelPendingDebounce();
    setDebouncedQuery(searchInput);
    if (activeTopicSlug === slug) {
      setActiveTopicSlug('');
    } else {
      setActiveTopicSlug(slug);
    }
    setActiveIssueFilter('all');
  };

  const handleSelectIssue = (issueSlug) => {
    cancelPendingDebounce();
    setDebouncedQuery(searchInput);
    setActiveIssueFilter(issueSlug);
  };

  // 5. Open Full-Page Judgment Reader (/judgments/:authorityId)
  const handleOpenDrawer = (authorityId) => {
    if (!authorityId) return;
    const currentSearch = window.location.search || '';
    navigate(`/judgments/${encodeURIComponent(authorityId)}`, {
      state: { fromSearch: currentSearch },
    });
  };

  // Copy helpers
  const handleCopyCitation = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedItem(id);
    showToast(`Copied citation: ${text}`);
    setTimeout(() => setCopiedItem(null), 2000);
  };

  // Filter topics for the active domain
  const visibleTopics = selectedDomain === 'ALL'
    ? topics
    : topics.filter((t) => t.primaryDomain === selectedDomain);

  const activeCourtObj = COURT_REGISTRY.find((c) => c.code === selectedCourt) || COURT_REGISTRY[0];
  const activeDomainObj = DOMAIN_OPTIONS.find((d) => d.id === selectedDomain) || DOMAIN_OPTIONS[0];

  return (
    <div className="judgments-page-wrapper">
      <div className="judgments-topic-container">
        {/* ─── BREADCRUMBS ─── */}
        <nav className="topic-breadcrumbs">
          <span className="crumb-root" onClick={handleClearSearch}>
            Judgments Library
          </span>
          <ChevronRight size={13} className="crumb-sep" />
          <span className="crumb-active">{activeCourtObj.name}</span>
          {selectedDomain !== 'ALL' && (
            <>
              <ChevronRight size={13} className="crumb-sep" />
              <span className="crumb-active">{activeDomainObj.label}</span>
            </>
          )}
          {activeTopicSlug && (
            <>
              <ChevronRight size={13} className="crumb-sep" />
              <span className="crumb-active">
                {topicDetail?.title || activeTopicSlug.replace(/-/g, ' ')}
              </span>
            </>
          )}
        </nav>

        {/* ─── JURISDICTION / COURT SELECTOR (EXTENSIBLE FOR HIGH COURTS) ─── */}
        <div className="court-jurisdiction-section">
          <div className="court-tabs-bar" role="tablist" aria-label="Courts">
            {COURT_REGISTRY.map((c) => {
              const isSelected = c.code === selectedCourt;
              return (
                <button
                  key={c.code}
                  className={`court-tab-card ${isSelected ? 'active' : ''}`}
                  onClick={() => handleSelectCourt(c.code)}
                  role="tab"
                  aria-selected={isSelected}
                  title={c.description}
                >
                  <Building size={14} />
                  <span>{c.shortName}</span>
                  {c.active ? (
                    <span className="court-badge-count">{c.count.toLocaleString()}</span>
                  ) : (
                    <span className="court-badge-next">Wave 2</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ─── HERO HEADER ─── */}
        <header className="topic-header-section">
          <div className="topic-title-row">
            <h1 className="topic-main-title">
              {topicDetail?.title || `${activeCourtObj.shortName} Judgments`}
            </h1>
            <span className="topic-count-pill">
              {activeCourtObj.active ? `${totalMatches.toLocaleString()} Judgments` : 'Ready to Ingest'}
            </span>
          </div>

          <p className="topic-lead-subtitle">
            {topicDetail?.subtitle ||
              'Access verified Supreme Court precedents, substantive ratios, and full-text reading drawers streaming directly from Cloudflare R2.'}
          </p>

          <div className="topic-meta-bar">
            <span>{activeCourtObj.name}</span>
            <span className="meta-dot">·</span>
            <span>{selectedCourt === 'SC' ? '35,415 Judgments Ingested' : 'Shard Configured'}</span>
            <span className="meta-dot">·</span>
            <span style={{ color: '#047857', fontWeight: 600 }}>Cloudflare R2 Reading Drawers Active</span>
          </div>

          {/* ─── SEARCH BAR ─── */}
          <div className="topic-search-wrap">
            <Search size={16} className="topic-search-icon" />
            <input
              type="text"
              className="topic-search-input"
              placeholder={`Search ${activeCourtObj.shortName} by case title, section (e.g. 439 CrPC, 138 NI Act, Art. 21) or keyword...`}
              value={searchInput}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
            />
            {searchInput && (
              <button
                className="btn-clear-search"
                onClick={handleClearQueryOnly}
                title="Clear query"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </header>

        {/* ─── SUBSTANTIVE LEGAL DOMAIN FILTER TABS ─── */}
        <div className="domain-tabs-scroll" role="tablist" aria-label="Legal Domains">
          {DOMAIN_OPTIONS.map((d) => {
            const isSelected = selectedDomain === d.id;
            return (
              <button
                key={d.id}
                className={`domain-pill-btn ${isSelected ? 'active' : ''}`}
                onClick={() => handleSelectDomain(d.id)}
                role="tab"
                aria-selected={isSelected}
              >
                <span>{d.label}</span>
                <span className="domain-pill-count">{d.count.toLocaleString()}</span>
              </button>
            );
          })}
        </div>

        {/* ─── PRECEDENT TOPICS FILTER PILLS (IF AVAILABLE FOR DOMAIN) ─── */}
        {visibleTopics.length > 0 && (
          <div className="topic-tabs-bar" style={{ marginBottom: '20px' }}>
            <button
              className={`topic-tab-pill ${!activeTopicSlug ? 'active' : ''}`}
              onClick={() => {
                cancelPendingDebounce();
                setDebouncedQuery(searchInput);
                setActiveTopicSlug('');
              }}
            >
              <span>All {activeDomainObj.label} Topics</span>
            </button>
            {visibleTopics.map((t) => {
              const isSelected = t.topicSlug === activeTopicSlug;
              return (
                <button
                  key={t.topicSlug}
                  className={`topic-tab-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => handleSelectTopic(t.topicSlug)}
                >
                  <span>{t.title.replace(/\s+Judgments$/i, '')}</span>
                  {t.totalJudgments > 0 && (
                    <span className="topic-tab-count">{t.totalJudgments.toLocaleString()}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ─── NARROW BY ISSUE PILLS (IF ACTIVE TOPIC HAS SUB-ISSUES) ─── */}
        {topicDetail?.issuePills && topicDetail.issuePills.length > 0 && (
          <section className="topic-section">
            <h3 className="topic-section-caption">NARROW BY LEGAL ISSUE</h3>
            <div className="narrow-pills-row">
              <button
                className={`narrow-pill ${activeIssueFilter === 'all' ? 'active' : ''}`}
                onClick={() => handleSelectIssue('all')}
              >
                <span>All Issues</span>
              </button>
              {topicDetail.issuePills.map((pill) => {
                const isActive = activeIssueFilter === pill.issueSlug;
                return (
                  <button
                    key={pill.issueSlug}
                    className={`narrow-pill ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectIssue(pill.issueSlug)}
                  >
                    <span>{pill.label}</span>
                    <span className="narrow-pill-count">{pill.count.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ─── EXTENSIBLE HIGH COURT READINESS BANNER ─── */}
        {!activeCourtObj.active && (
          <div className="high-court-ready-card">
            <Scale size={32} style={{ color: '#6366f1', marginBottom: '8px' }} />
            <h3 style={{ margin: '0 0 6px 0', fontSize: '1.05rem', fontWeight: 700, color: '#1e293b' }}>
              {activeCourtObj.name} Shard Configured
            </h3>
            <p style={{ color: '#64748b', fontSize: '0.88rem', maxWidth: '600px', margin: '0 auto 16px auto', lineHeight: 1.5 }}>
              This High Court is pre-registered in our schema. Run the Wave 2 ETL pipeline command below anytime to ingest and store all full-text reading drawers:
            </p>
            <code style={{ background: '#0f172a', color: '#38bdf8', padding: '8px 16px', borderRadius: '6px', fontSize: '0.82rem', display: 'inline-block', marginBottom: '14px' }}>
              python ingest_precedents.py --courts {activeCourtObj.code} --storage-mode r2 --batch-size 500
            </code>
            <div>
              <button
                className="btn-modal-action-dark"
                onClick={() => handleSelectCourt('SC')}
              >
                Browse Supreme Court Judgments (35,415 Active)
              </button>
            </div>
          </div>
        )}

        {/* ─── PRECEDENT CARDS SECTION (METADATA FROM NEON DB) ─── */}
        {activeCourtObj.active && (
          <section className="topic-section">
            <div className="section-header-block">
              <h2 className="topic-section-caption">
                {debouncedQuery.trim() ? 'SEARCH RESULTS' : 'LEADING PRECEDENTS & AUTHORITIES'}
              </h2>
              <p className="section-sub-text">
                Ranked by citation network hierarchy, bench strength, and substantive legal ratio.
              </p>
            </div>

            {loading ? (
              <div className="drawer-loading">
                <RefreshCw className="animate-spin" size={24} />
                <span>Loading verified precedents from Neon PostgreSQL...</span>
              </div>
            ) : error ? (
              <div className="search-error-banner" role="alert">
                <div className="search-error-content">
                  <AlertTriangle size={18} className="search-error-icon" />
                  <div>
                    <div className="search-error-title">Could not load precedents</div>
                    <div className="search-error-msg">{error}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="search-error-retry-btn"
                  onClick={fetchPrecedentsList}
                >
                  <RefreshCw size={13} />
                  <span>Retry</span>
                </button>
              </div>
            ) : precedents.length === 0 ? (
              <div
                className="drawer-loading"
                style={{ padding: '40px 20px', background: '#f8fafc', borderRadius: '8px' }}
              >
                <Scale size={32} style={{ color: '#94a3b8' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>No precedents found matching your criteria.</p>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Try adjusting your search query or clear filters to view all precedents.
                </span>
                <button
                  className="btn-modal-action-subtle"
                  style={{ marginTop: '10px' }}
                  onClick={handleClearSearch}
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="leading-judgments-grid">
                {precedents.map((item) => (
                  <div
                    key={item.authorityId || item.primaryCitation}
                    className="judgment-card-box clickable"
                    onClick={() => handleOpenDrawer(item.authorityId)}
                  >
                    <div className="judgment-card-header-row">
                      <h3 className="judgment-card-title">{item.caseTitle}</h3>
                      <div className="judgment-card-badges">
                        <span className="tag-pill">{item.courtName || 'Supreme Court of India'}</span>
                        {item.judgmentDate && <span className="tag-pill">{item.judgmentDate}</span>}
                        {item.primaryCitation && (
                          <span className="tag-pill" style={{ color: '#4338ca', fontWeight: 600 }}>
                            {item.primaryCitation}
                          </span>
                        )}
                        {item.citedByCount > 0 && (
                          <span
                            className="tag-pill"
                            style={{ background: '#ecfdf5', color: '#047857', fontWeight: 600 }}
                          >
                            Cited by {item.citedByCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {item.summary && (
                      <p className="judgment-card-ratio">
                        <strong>Ratio:</strong> {item.summary}
                      </p>
                    )}

                    {item.keyPropositions && item.keyPropositions.length > 0 && (
                      <div className="propositions-block">
                        <span className="prop-lead">Key Legal Propositions:</span>
                        <ul className="prop-list">
                          {item.keyPropositions.slice(0, 2).map((prop, idx) => (
                            <li key={idx}>{prop}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.actSectionTuples && item.actSectionTuples.length > 0 && (
                      <div className="statutory-tuples-row">
                        {item.actSectionTuples.slice(0, 4).map((t, idx) => (
                          <span key={idx} className="tuple-pill">
                            {t.replace(':', ' § ')}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="card-footer-actions">
                      <button
                        className="btn-read-full-judgment"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenDrawer(item.authorityId);
                        }}
                      >
                        <BookOpen size={13} />
                        <span>Read Full Judgment</span>
                      </button>

                      {item.primaryCitation && (
                        <button
                          className="btn-card-copy-cite"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyCitation(item.primaryCitation, item.authorityId);
                          }}
                        >
                          {copiedItem === item.authorityId ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedItem === item.authorityId ? 'Copied' : 'Copy Cite'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* ─── TOAST NOTIFICATION ─── */}
      {toastMsg && <div className="toast-popup">{toastMsg}</div>}
    </div>
  );
};

export default JudgmentsPage;
