import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Plus,
  RefreshCw,
  Scale,
} from 'lucide-react';
import {
  getRelatedCitationsPage,
  getRelatedJudgments,
} from '../services/judgmentApi';
import '../styles/JudgmentsPage.css';

const NEGATIVE_TREATMENTS = new Set(['OVERRULED', 'PER_INCURIAM', 'DISTINGUISHED']);
const PAGE_SIZE = 20;

const TREATMENT_BADGE_MAP = {
  OVERRULED: {
    label: 'Overruled',
    className: 'related-status-pill badge-rose bg-rose-50 text-rose-700 border border-rose-200',
  },
  PER_INCURIAM: {
    label: 'Per Incuriam',
    className: 'related-status-pill badge-rose bg-rose-50 text-rose-700 border border-rose-200',
  },
  DISTINGUISHED: {
    label: 'Distinguished',
    className: 'related-status-pill badge-distinguished',
  },
};

function formatSnippetFallback(raw) {
  if (!raw || typeof raw !== 'string') {
    return '';
  }
  let text = raw.replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }
  const startsMidWord = /^[a-z,;:\])]/.test(text);
  const endsCleanly = /[.!?…"'”)]$/.test(text);
  if (startsMidWord && !text.startsWith('…')) {
    text = `…${text}`;
  }
  if (!endsCleanly) {
    text = `${text}…`;
  }
  return text;
}

function getOrCreateCacheBucket(cacheMap, authorityId) {
  let bucket = cacheMap.get(authorityId);
  if (!bucket) {
    bucket = {};
    cacheMap.set(authorityId, bucket);
  }
  return bucket;
}

function dedupeByAuthorityId(existingItems, incomingItems) {
  const seen = new Set();
  const result = [];
  for (const list of [existingItems, incomingItems]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = item?.authorityId;
      if (!id) {
        result.push(item);
      } else if (!seen.has(id)) {
        seen.add(id);
        result.push(item);
      }
    }
  }
  return result;
}

function initBucketFromSummary(summaryData) {
  const citedByItems = Array.isArray(summaryData?.citedBy) ? summaryData.citedBy : [];
  const reliesOnItems = Array.isArray(summaryData?.reliesOn) ? summaryData.reliesOn : [];
  const citedTotal = summaryData?.citedByCount ?? citedByItems.length;
  const reliesTotal = summaryData?.reliesOnCount ?? reliesOnItems.length;

  return {
    summary: summaryData,
    citedByAll: {
      items: citedByItems,
      totalCount: citedTotal,
      hasMore: citedByItems.length < citedTotal,
    },
    reliesOnAll: {
      items: reliesOnItems,
      totalCount: reliesTotal,
      hasMore: reliesOnItems.length < reliesTotal,
    },
    citedByNegative: null,
    reliesOnNegative: null,
  };
}

/**
 * Shared 3-Tab Related Judgments Panel (Cited By | Relies On | Similar Cases)
 * reused in both JudgmentsPage and InspectorRightPane.
 */
export const RelatedJudgmentsPanel = ({
  authorityId,
  currentAuthorityTitle = '',
  cacheRef,
  onOpenAuthority,
  onJumpInCurrentJudgment,
  onSaveToMatter,
  onUseInDraft,
}) => {
  const internalCacheRef = useRef(new Map());
  const effectiveCacheRef = cacheRef || internalCacheRef;
  const requestIdRef = useRef(0);
  const pageReqIdRef = useRef(0);
  const lastPageActionRef = useRef(null);

  const [subTab, setSubTab] = useState('CITED_BY'); // 'CITED_BY' | 'RELIES_ON' | 'SIMILAR'
  const [citedFilter, setCitedFilter] = useState('ALL'); // 'ALL' | 'NEGATIVE'
  const [reliesOnFilter, setReliesOnFilter] = useState('ALL'); // 'ALL' | 'NEGATIVE'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pageError, setPageError] = useState(null);
  const [filterLoading, setFilterLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bucketSnapshot, setBucketSnapshot] = useState(null);

  const loadSummary = useCallback(
    async (forceRefresh = false) => {
      if (!authorityId) {
        setBucketSnapshot(null);
        setLoading(false);
        return;
      }

      const cacheMap = effectiveCacheRef.current;
      if (!forceRefresh && cacheMap.has(authorityId)) {
        setBucketSnapshot({ ...cacheMap.get(authorityId) });
        setError(null);
        setPageError(null);
        setLoading(false);
        return;
      }

      const reqId = ++requestIdRef.current;
      setLoading(true);
      setError(null);
      setPageError(null);

      try {
        const resp = await getRelatedJudgments(authorityId, 15);
        if (reqId !== requestIdRef.current) {
          return;
        }
        const bucket = initBucketFromSummary(resp);
        cacheMap.set(authorityId, bucket);
        setBucketSnapshot({ ...bucket });
      } catch (err) {
        if (reqId !== requestIdRef.current) {
          return;
        }
        setError(err?.message || 'Unable to load related Supreme Court authorities.');
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [authorityId, effectiveCacheRef]
  );

  useEffect(() => {
    pageReqIdRef.current += 1;
    lastPageActionRef.current = null;
    setSubTab('CITED_BY');
    setCitedFilter('ALL');
    setReliesOnFilter('ALL');
    setFilterLoading(false);
    setLoadingMore(false);
    setPageError(null);
    loadSummary(false);
  }, [authorityId, loadSummary]);

  const handleSwitchSubTab = (nextTab) => {
    if (nextTab === subTab) {
      return;
    }
    pageReqIdRef.current += 1;
    lastPageActionRef.current = null;
    setFilterLoading(false);
    setLoadingMore(false);
    setPageError(null);
    setSubTab(nextTab);
  };

  const handleToggleTreatmentFilter = async (direction, nextFilter) => {
    const isCitedBy = direction === 'CITED_BY';
    const setFilter = isCitedBy ? setCitedFilter : setReliesOnFilter;
    const negBucketKey = isCitedBy ? 'citedByNegative' : 'reliesOnNegative';

    const reqId = ++pageReqIdRef.current;
    lastPageActionRef.current = null;
    setFilter(nextFilter);
    setPageError(null);

    if (nextFilter !== 'NEGATIVE' || !authorityId) {
      setFilterLoading(false);
      return;
    }

    const cacheMap = effectiveCacheRef.current;
    const bucket = getOrCreateCacheBucket(cacheMap, authorityId);
    if (bucket[negBucketKey]) {
      setFilterLoading(false);
      setBucketSnapshot({ ...bucket });
      return;
    }

    setFilterLoading(true);
    try {
      const pageResp = await getRelatedCitationsPage(authorityId, {
        direction,
        treatment: 'NEGATIVE',
        offset: 0,
        limit: PAGE_SIZE,
      });
      if (reqId !== pageReqIdRef.current) {
        return;
      }
      const items = dedupeByAuthorityId([], pageResp?.items || []);
      const nextBucket = {
        ...getOrCreateCacheBucket(cacheMap, authorityId),
        [negBucketKey]: {
          items,
          totalCount: pageResp?.totalCount ?? items.length,
          hasMore: Boolean(pageResp?.hasMore),
        },
      };
      cacheMap.set(authorityId, nextBucket);
      setBucketSnapshot(nextBucket);
    } catch (err) {
      if (reqId === pageReqIdRef.current) {
        lastPageActionRef.current = { type: 'FILTER', direction, nextFilter };
        setPageError(err?.message || 'Could not load filtered negative citations.');
      }
    } finally {
      if (reqId === pageReqIdRef.current) {
        setFilterLoading(false);
      }
    }
  };

  const handleLoadMore = async () => {
    if (!authorityId || !bucketSnapshot || loadingMore) {
      return;
    }

    const isCitedBy = subTab === 'CITED_BY';
    const isNegative = (isCitedBy ? citedFilter : reliesOnFilter) === 'NEGATIVE';
    const bucketKey = isCitedBy
      ? isNegative
        ? 'citedByNegative'
        : 'citedByAll'
      : isNegative
        ? 'reliesOnNegative'
        : 'reliesOnAll';
    const currentSlice = bucketSnapshot[bucketKey];
    if (!currentSlice) {
      return;
    }

    const reqId = ++pageReqIdRef.current;
    lastPageActionRef.current = null;
    setPageError(null);
    setLoadingMore(true);
    try {
      const pageResp = await getRelatedCitationsPage(authorityId, {
        direction: isCitedBy ? 'CITED_BY' : 'RELIES_ON',
        treatment: isNegative ? 'NEGATIVE' : 'ALL',
        offset: currentSlice.items.length,
        limit: PAGE_SIZE,
      });
      if (reqId !== pageReqIdRef.current) {
        return;
      }

      const incoming = Array.isArray(pageResp?.items) ? pageResp.items : [];
      const merged = dedupeByAuthorityId(currentSlice.items, incoming);
      const totalCount = pageResp?.totalCount ?? currentSlice.totalCount;
      const cacheMap = effectiveCacheRef.current;
      const nextBucket = {
        ...getOrCreateCacheBucket(cacheMap, authorityId),
        [bucketKey]: {
          items: merged,
          totalCount,
          hasMore: Boolean(pageResp?.hasMore) && merged.length < totalCount,
        },
      };
      cacheMap.set(authorityId, nextBucket);
      setBucketSnapshot(nextBucket);
    } catch (err) {
      if (reqId === pageReqIdRef.current) {
        lastPageActionRef.current = { type: 'LOAD_MORE' };
        setPageError(err?.message || 'Could not load more citations.');
      }
    } finally {
      if (reqId === pageReqIdRef.current) {
        setLoadingMore(false);
      }
    }
  };

  const handleRetryPageError = () => {
    const failed = lastPageActionRef.current;
    if (failed?.type === 'FILTER') {
      handleToggleTreatmentFilter(failed.direction, failed.nextFilter);
      return;
    }
    if (failed?.type === 'LOAD_MORE') {
      handleLoadMore();
      return;
    }
    setPageError(null);
  };

  if (loading) {
    return (
      <div className="related-panel-loading" aria-busy="true">
        <div className="related-skeleton-bar" />
        <div className="related-skeleton-card" />
        <div className="related-skeleton-card" />
        <div className="related-skeleton-card" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="related-error-box">
        <p>{error}</p>
        <button
          type="button"
          className="btn-modal-action-subtle"
          onClick={() => loadSummary(true)}
        >
          <RefreshCw size={13} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const summary = bucketSnapshot?.summary;
  if (!summary) {
    return null;
  }

  const citedByCount = summary.citedByCount ?? 0;
  const reliesOnCount = summary.reliesOnCount ?? 0;
  const negativeTreatmentCount = summary.negativeTreatmentCount ?? 0;
  const reliesOnNegativeCount = summary.reliesOnNegativeCount ?? 0;
  const similarCases = Array.isArray(summary.similarCases) ? summary.similarCases : [];

  const activeSlice =
    subTab === 'CITED_BY'
      ? citedFilter === 'NEGATIVE'
        ? bucketSnapshot.citedByNegative || { items: [], totalCount: negativeTreatmentCount, hasMore: false }
        : bucketSnapshot.citedByAll
      : subTab === 'RELIES_ON'
        ? reliesOnFilter === 'NEGATIVE'
          ? bucketSnapshot.reliesOnNegative || { items: [], totalCount: reliesOnNegativeCount, hasMore: false }
          : bucketSnapshot.reliesOnAll
        : { items: similarCases, totalCount: similarCases.length, hasMore: false };

  const visibleItems = activeSlice?.items || [];
  const hasMore = Boolean(activeSlice?.hasMore) && visibleItems.length < (activeSlice?.totalCount || 0);

  const showFilterBar =
    (subTab === 'CITED_BY' && negativeTreatmentCount > 0) ||
    (subTab === 'RELIES_ON' && reliesOnNegativeCount > 0);
  const activeFilterValue = subTab === 'CITED_BY' ? citedFilter : reliesOnFilter;
  const activeFilterAllCount = subTab === 'CITED_BY' ? citedByCount : reliesOnCount;
  const activeFilterNegCount = subTab === 'CITED_BY' ? negativeTreatmentCount : reliesOnNegativeCount;

  const renderEmptyState = () => {
    if (
      (subTab === 'CITED_BY' && citedFilter === 'NEGATIVE') ||
      (subTab === 'RELIES_ON' && reliesOnFilter === 'NEGATIVE')
    ) {
      return 'No overruling, per incuriam, or distinguished treatments recorded in the SC Corpus.';
    }
    if (subTab === 'CITED_BY') {
      return 'No citing Supreme Court judgments recorded in the SC Corpus yet.';
    }
    if (subTab === 'RELIES_ON') {
      return 'No relied-upon Supreme Court authorities recorded in the SC Corpus yet.';
    }
    return 'No vector-similar Supreme Court precedents available for this authority yet.';
  };

  return (
    <div
      className="related-panel-root"
      aria-label={currentAuthorityTitle ? `Related judgments for ${currentAuthorityTitle}` : 'Related judgments'}
    >
      {/* ─── SUB-TABS & SC CORPUS INDICATOR ─── */}
      <div className="related-header-strip">
        <div className="related-subtabs" role="tablist" aria-label="Related judgment categories">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'CITED_BY'}
            className={`related-subtab-btn ${subTab === 'CITED_BY' ? 'active' : ''}`}
            onClick={() => handleSwitchSubTab('CITED_BY')}
          >
            Cited By ({citedByCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'RELIES_ON'}
            className={`related-subtab-btn ${subTab === 'RELIES_ON' ? 'active' : ''}`}
            onClick={() => handleSwitchSubTab('RELIES_ON')}
          >
            Relies On ({reliesOnCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'SIMILAR'}
            className={`related-subtab-btn ${subTab === 'SIMILAR' ? 'active' : ''}`}
            onClick={() => handleSwitchSubTab('SIMILAR')}
          >
            Similar Cases ({similarCases.length})
          </button>
        </div>

        <span
          className="related-scope-tag"
          title="Citation edges and similarity scores reflect the ingested Supreme Court corpus."
        >
          SC Corpus
        </span>
      </div>

      {/* ─── NEGATIVE / DISTINGUISHED FILTER INSIDE CITED BY & RELIES ON ─── */}
      {showFilterBar && (
        <div className="related-filter-bar">
          <button
            type="button"
            className={`related-filter-pill ${activeFilterValue === 'ALL' ? 'active' : ''}`}
            onClick={() => handleToggleTreatmentFilter(subTab, 'ALL')}
          >
            All ({activeFilterAllCount})
          </button>
          <button
            type="button"
            className={`related-filter-pill ${activeFilterValue === 'NEGATIVE' ? 'active negative' : ''}`}
            onClick={() => handleToggleTreatmentFilter(subTab, 'NEGATIVE')}
          >
            Negative &amp; Distinguished ({activeFilterNegCount})
          </button>
        </div>
      )}

      {pageError && (
        <div className="related-inline-error" role="alert">
          <span>{pageError}</span>
          <button
            type="button"
            className="btn-modal-action-subtle"
            onClick={handleRetryPageError}
          >
            <RefreshCw size={12} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* ─── LIST / SKELETON / EMPTY STATE ─── */}
      {filterLoading ? (
        <div className="related-panel-loading">
          <div className="related-skeleton-card" />
          <div className="related-skeleton-card" />
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="related-empty-state">
          <Scale size={24} style={{ color: '#94a3b8' }} />
          <p>{renderEmptyState()}</p>
        </div>
      ) : (
        <div className="related-cards-list">
          {visibleItems.map((item, idx) => {
            const treatmentMeta = TREATMENT_BADGE_MAP[item.treatmentType] || null;
            const isPotentiallyOverruled = item.goodLawStatus === 'POTENTIALLY_OVERRULED';
            const showGoodLaw =
              !isPotentiallyOverruled &&
              (item.treatmentType === 'CITED' || item.treatmentType === 'SIMILAR') &&
              item.goodLawStatus === 'GOOD_LAW';
            const hasNegativeTreatment = NEGATIVE_TREATMENTS.has(item.treatmentType);
            const snippetText = !item.substantiveReason && hasNegativeTreatment
              ? formatSnippetFallback(item.treatmentSnippet)
              : '';
            const hasPassageJump = Boolean(item.anchorQuote || hasNegativeTreatment);
            const matchPercent =
              subTab === 'SIMILAR' && item.similarityScore != null
                ? Math.round(Math.max(0, Math.min(1, item.similarityScore)) * 100)
                : null;

            return (
              <article
                key={`${subTab}-${item.authorityId}-${item.paraRef || idx}`}
                className="related-card"
              >
                {/* Top Row: Title & Status Badges */}
                <div className="related-card-top">
                  <button
                    type="button"
                    className="related-card-title-btn"
                    onClick={() => onOpenAuthority?.(item.authorityId, null)}
                  >
                    {item.caseTitle}
                  </button>

                  <div className="related-card-pills">
                    {treatmentMeta && (
                      <span className={treatmentMeta.className}>{treatmentMeta.label}</span>
                    )}
                    {isPotentiallyOverruled && (
                      <span className="related-status-pill badge-rose bg-rose-50 text-rose-700 border border-rose-200">
                        Potentially Overruled
                      </span>
                    )}
                    {showGoodLaw && (
                      <span className="related-status-pill badge-emerald bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Good Law
                      </span>
                    )}
                    {matchPercent !== null && (
                      <span className="related-match-pill">{matchPercent}% match</span>
                    )}
                  </div>
                </div>

                {/* Metadata Strip */}
                <div className="related-card-meta">
                  {item.primaryCitation && (
                    <span className="related-meta-cite">{item.primaryCitation}</span>
                  )}
                  {item.decisionYear && <span className="tag-pill">{item.decisionYear}</span>}
                  {item.courtCode && <span className="tag-pill">{item.courtCode}</span>}
                  {item.benchCount > 0 && (
                    <span className="tag-pill">
                      {item.isConstitutionBench
                        ? `${item.benchCount}J Const. Bench`
                        : `${item.benchCount}J`}
                    </span>
                  )}
                  {item.citedByCount > 0 && (
                    <span className="tag-pill">Cited by {item.citedByCount}</span>
                  )}
                </div>

                {/* Rationale or Negative Fallback Snippet */}
                {item.substantiveReason ? (
                  <div className="related-reason-box">
                    <p>{item.substantiveReason}</p>
                    {item.paraRef && <span className="related-para-badge">{item.paraRef}</span>}
                  </div>
                ) : snippetText ? (
                  <div className="related-snippet">
                    <p>{snippetText}</p>
                    {item.paraRef && <span className="related-para-badge">{item.paraRef}</span>}
                  </div>
                ) : null}

                {/* Similar Cases Ratio & Crosswalk Shared Tuples */}
                {subTab === 'SIMILAR' && (
                  <>
                    {item.twoLineRatio && (
                      <p className="related-ratio-clamp">{item.twoLineRatio}</p>
                    )}
                    {item.sharedTuples && item.sharedTuples.length > 0 && (
                      <div className="statutory-tuples-row">
                        {item.sharedTuples.map((tupleStr) => (
                          <span key={tupleStr} className="tuple-pill">
                            {tupleStr.replace(':', ' § ')}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Action Links & Optional Studio Buttons */}
                {(hasPassageJump ||
                  (isPotentiallyOverruled && item.overruledByAuthorityId) ||
                  onSaveToMatter ||
                  onUseInDraft) && (
                  <div className="related-card-actions">
                    <div className="related-nav-links">
                      {subTab === 'CITED_BY' && hasPassageJump && (
                        <button
                          type="button"
                          className="related-action-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAuthority?.(item.authorityId, {
                              anchorQuote: item.anchorQuote,
                              paraRef: item.paraRef,
                            });
                          }}
                        >
                          <span>Read passage</span>
                          <ArrowRight size={12} />
                        </button>
                      )}

                      {subTab === 'RELIES_ON' && hasPassageJump && (
                        <button
                          type="button"
                          className="related-action-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpInCurrentJudgment?.({
                              anchorQuote: item.anchorQuote,
                              paraRef: item.paraRef,
                            });
                          }}
                        >
                          <span>Read passage here</span>
                          <ArrowRight size={12} />
                        </button>
                      )}

                      {isPotentiallyOverruled && item.overruledByAuthorityId && (
                        <button
                          type="button"
                          className="related-action-link danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAuthority?.(item.overruledByAuthorityId, null);
                          }}
                        >
                          <span>View Overruling Case</span>
                          <ArrowRight size={12} />
                        </button>
                      )}
                    </div>

                    {(onSaveToMatter || onUseInDraft) && (
                      <div className="related-studio-btns">
                        {onSaveToMatter && (
                          <button
                            type="button"
                            className="related-studio-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSaveToMatter(item);
                            }}
                          >
                            <Bookmark size={12} />
                            <span>Save to Matter</span>
                          </button>
                        )}
                        {onUseInDraft && (
                          <button
                            type="button"
                            className="related-studio-btn primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUseInDraft(item);
                            }}
                          >
                            <Plus size={12} />
                            <span>Use in draft</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {hasMore && (
            <button
              type="button"
              className="related-load-more-btn"
              disabled={loadingMore}
              onClick={handleLoadMore}
            >
              {loadingMore ? 'Loading more authorities…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default RelatedJudgmentsPanel;
