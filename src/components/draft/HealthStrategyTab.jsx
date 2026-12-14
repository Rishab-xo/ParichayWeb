import { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { ShieldCheck, ChevronDown, ChevronRight, RefreshCw, Target } from 'lucide-react';
import { getDraftHealth } from '../../services/workspaceApi';
import { isAbortError } from '../../services/httpClient';
import ForumSelector from './ForumSelector';

const STATUS_META = {
    BLOCKED: { label: 'Blocked', className: 'status-blocked' },
    NEEDS_ATTENTION: { label: 'Needs attention', className: 'status-attention' },
    READY: { label: 'Ready', className: 'status-ready' },
};

const SEVERITY_CLASS = {
    HIGH: 'sev-high',
    MEDIUM: 'sev-medium',
    WARNING: 'sev-warning',
    INFO: 'sev-info',
};

/**
 * Tab 1 — Health & Strategy.
 * DraftHealthReportDTO: { overallStatus, score, checks: [{ code, severity, message, remediation, affectedItems }] }
 * Strategy plan: draft.verificationReport.strategyPlan (hidden when null).
 */
const HealthStrategyTab = ({ workspaceId, draft, manifest, isPopulating, onDraftUpdated, onOpenParticulars }) => {
    const [result, setResult] = useState({ key: null, report: null, error: null });
    const [reloadKey, setReloadKey] = useState(0);
    const [strategyOpen, setStrategyOpen] = useState(true);

    const draftId = draft?.draftId;
    const draftVersion = draft?.version;
    const strategyPlan = draft?.verificationReport?.strategyPlan || null;

    // Re-check whenever the draft version changes (every save bumps it) or the user asks to.
    const requestKey = workspaceId && draftId && !isPopulating ? `${draftId}:${draftVersion}:${reloadKey}` : null;

    useEffect(() => {
        if (!requestKey) return undefined;
        const controller = new AbortController();
        getDraftHealth(workspaceId, draftId, { signal: controller.signal })
            .then((data) => {
                if (!controller.signal.aborted) setResult({ key: requestKey, report: data, error: null });
            })
            .catch((err) => {
                if (isAbortError(err) || controller.signal.aborted) return;
                setResult({ key: requestKey, report: null, error: err?.message || 'Could not load draft health.' });
            });
        return () => controller.abort();
    }, [requestKey, workspaceId, draftId]);

    const loading = requestKey !== null && result.key !== requestKey;
    const report = result.report && result.report.draftId === draftId ? result.report : null;
    const error = result.key === requestKey ? result.error : null;

    const handleRefresh = useCallback(() => setReloadKey((k) => k + 1), []);

    const statusMeta = report ? (STATUS_META[report.overallStatus] || { label: report.overallStatus, className: 'status-unknown' }) : null;
    const checks = report?.checks || [];

    return (
        <div className="draft-sidebar-tab-body health-strategy-tab">
            <ForumSelector
                workspaceId={workspaceId}
                draft={draft}
                manifest={manifest}
                disabled={isPopulating}
                onDraftUpdated={onDraftUpdated}
                onOpenParticulars={onOpenParticulars}
            />

            <section className="health-card">
                <header className="health-card-header">
                    <ShieldCheck size={14} />
                    <strong>Draft health</strong>
                    <button type="button" className="btn-icon-subtle health-refresh" title="Re-check" onClick={handleRefresh} disabled={loading || isPopulating}>
                        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                    </button>
                </header>

                {isPopulating && <p className="muted small">Health check will run once drafting finishes.</p>}
                {!isPopulating && error && <p className="error-text small">{error}</p>}
                {!isPopulating && !error && !report && loading && <p className="muted small">Checking draft…</p>}

                {!isPopulating && report && (
                    <>
                        <div className="health-status-row">
                            <span className={`health-status-badge ${statusMeta.className}`}>{statusMeta.label}</span>
                            <span className="health-score">Score {report.score}/100</span>
                        </div>

                        {checks.length === 0 ? (
                            <p className="muted small">No issues found.</p>
                        ) : (
                            <ul className="health-issues-list">
                                {checks.map((issue, idx) => (
                                    <li key={`${issue.code}-${idx}`} className={`health-issue ${SEVERITY_CLASS[issue.severity] || 'sev-info'}`}>
                                        <div className="health-issue-top">
                                            <span className="health-issue-severity">{issue.severity}</span>
                                            <span className="health-issue-code">{issue.code}</span>
                                        </div>
                                        <p className="health-issue-message">{issue.message}</p>
                                        {issue.remediation && <p className="health-issue-remediation">{issue.remediation}</p>}
                                        {issue.affectedItems?.length > 0 && (
                                            <p className="health-issue-affected">{issue.affectedItems.join(', ')}</p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </section>

            {strategyPlan && (
                <section className="health-card strategy-card">
                    <button
                        type="button"
                        className="strategy-card-toggle"
                        onClick={() => setStrategyOpen((o) => !o)}
                        aria-expanded={strategyOpen}
                    >
                        {strategyOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <Target size={14} />
                        <strong>Strategy &amp; opposition plan</strong>
                    </button>
                    {strategyOpen && (
                        <div className="strategy-card-body">
                            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
                                {strategyPlan}
                            </ReactMarkdown>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
};

export default HealthStrategyTab;
