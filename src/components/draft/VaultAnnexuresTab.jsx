import { useEffect, useMemo, useState } from 'react';
import { Paperclip, FileText } from 'lucide-react';
import { getWorkspace } from '../../services/workspaceApi';
import { isAbortError } from '../../services/httpClient';

/**
 * Tab 3 — Vault / Annexures.
 * Annexure labels mirror the backend exactly (HybridTemplateDraftService.buildAnnexureSummary):
 * case-context documents (includedInCaseContext) in upload order (createdAt ASC), labelled
 * `${manifest.effectiveAnnexurePrefix()}${n}` where the effective prefix defaults to "A-".
 */
const VaultAnnexuresTab = ({ workspaceId, annexurePrefix }) => {
    const [result, setResult] = useState({ key: null, documents: [], error: null });

    useEffect(() => {
        if (!workspaceId) return undefined;
        const controller = new AbortController();
        getWorkspace(workspaceId)
            .then((detail) => {
                if (!controller.signal.aborted) setResult({ key: workspaceId, documents: detail?.documents || [], error: null });
            })
            .catch((err) => {
                if (isAbortError(err) || controller.signal.aborted) return;
                setResult({ key: workspaceId, documents: [], error: err?.message || 'Could not load workspace documents.' });
            });
        return () => controller.abort();
    }, [workspaceId]);

    const loading = Boolean(workspaceId) && result.key !== workspaceId;
    const documents = useMemo(() => (result.key === workspaceId ? result.documents : []), [result, workspaceId]);
    const error = result.key === workspaceId ? result.error : null;

    const prefix = annexurePrefix && annexurePrefix.trim() ? annexurePrefix.trim() : 'A-';

    const { annexures, others } = useMemo(() => {
        const inContext = documents
            .filter((d) => d.includedInCaseContext)
            .slice()
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        return {
            annexures: inContext.map((d, i) => ({ doc: d, label: `${prefix}${i + 1}` })),
            others: documents.filter((d) => !d.includedInCaseContext),
        };
    }, [documents, prefix]);

    return (
        <div className="draft-sidebar-tab-body vault-tab">
            {loading && <p className="muted small">Loading documents…</p>}
            {error && <p className="error-text small">{error}</p>}

            {!loading && !error && documents.length === 0 && (
                <p className="muted small">No documents in this workspace yet. Upload them from Documents.</p>
            )}

            {annexures.length > 0 && (
                <section className="health-card">
                    <header className="health-card-header">
                        <Paperclip size={14} />
                        <strong>Annexures ({annexures.length})</strong>
                    </header>
                    <ul className="vault-doc-list">
                        {annexures.map(({ doc, label }) => (
                            <li key={doc.documentId} className="vault-doc-item">
                                <span className="annexure-label">Annexure {label}</span>
                                <span className="vault-doc-name" title={doc.fileName}>{doc.fileName}</span>
                                <span className="vault-doc-meta">
                                    {doc.documentType}{doc.totalPages ? ` · ${doc.totalPages} pp` : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {others.length > 0 && (
                <section className="health-card">
                    <header className="health-card-header">
                        <FileText size={14} />
                        <strong>Not in case context ({others.length})</strong>
                    </header>
                    <ul className="vault-doc-list">
                        {others.map((doc) => (
                            <li key={doc.documentId} className="vault-doc-item muted">
                                <span className="vault-doc-name" title={doc.fileName}>{doc.fileName}</span>
                                <span className="vault-doc-meta">{doc.documentType}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
};

export default VaultAnnexuresTab;
