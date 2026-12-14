import { memo, useState } from 'react';
import { Scale } from 'lucide-react';
import HealthStrategyTab from './HealthStrategyTab';
import VaultAnnexuresTab from './VaultAnnexuresTab';

const TABS = [
    { id: 'HEALTH', label: 'Health & Strategy' },
    { id: 'PRECEDENTS', label: 'Precedents' },
    { id: 'VAULT', label: 'Vault' },
];

/** Tab 2 — Precedents (placeholder shell for Step 2B). */
function PrecedentsPlaceholder({ draft }) {
    const cited = draft?.verificationReport?.citedAuthorityIds?.length || 0;
    const readyToWeave = draft?.verificationReport?.readyToWeaveAuthorityIds?.length || 0;
    return (
        <div className="draft-sidebar-tab-body precedents-tab">
            <section className="health-card">
                <header className="health-card-header">
                    <Scale size={14} />
                    <strong>Precedents</strong>
                </header>
                <p className="precedents-count">
                    {cited} {cited === 1 ? 'authority' : 'authorities'} cited in this draft
                </p>
                {readyToWeave > 0 && (
                    <p className="muted small">{readyToWeave} pinned and ready to weave</p>
                )}
                <p className="muted small">Precedent search and weaving will appear here.</p>
            </section>
        </div>
    );
}

/**
 * Unified right sidebar: three flat tabs, no nested sub-tabs. Tab state lives here so switching tabs
 * never re-renders the studio or the editor canvas.
 */
const DraftSidebarTabs = ({ workspaceId, draft, manifest, isPopulating, onDraftUpdated, onOpenParticulars }) => {
    const [activeTab, setActiveTab] = useState('HEALTH');

    return (
        <div className="draft-sidebar-pane">
            <div className="sidebar-top-tabs" role="tablist">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === t.id}
                        className={`sidebar-tab-pill ${activeTab === t.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(t.id)}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {activeTab === 'HEALTH' && (
                <HealthStrategyTab
                    workspaceId={workspaceId}
                    draft={draft}
                    manifest={manifest}
                    isPopulating={isPopulating}
                    onDraftUpdated={onDraftUpdated}
                    onOpenParticulars={onOpenParticulars}
                />
            )}
            {activeTab === 'PRECEDENTS' && <PrecedentsPlaceholder draft={draft} />}
            {activeTab === 'VAULT' && (
                <VaultAnnexuresTab workspaceId={workspaceId} annexurePrefix={manifest?.annexurePrefix} />
            )}
        </div>
    );
};

export default memo(DraftSidebarTabs);
