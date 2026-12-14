import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { updateDraftFormatProfile } from '../../services/workspaceApi';

/**
 * Mirrors the backend CourtFormatProfile enum exactly (templates/domain/CourtFormatProfile.java).
 * Only the labels are frontend copy; the values are the persisted enum constants.
 */
const COURT_FORMAT_PROFILES = [
    { value: 'SC_A4', label: 'Supreme Court (A4)' },
    { value: 'HC_A4', label: 'High Court (A4)' },
    { value: 'HC_LEGAL', label: 'High Court (legal size)' },
    { value: 'DISTRICT_STANDARD', label: 'District / trial court' },
    { value: 'LEGAL_NOTICE', label: 'Legal notice' },
];

function humanizeEnum(value) {
    if (!value) return null;
    return String(value)
        .toLowerCase()
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

/**
 * Template-aware forum selector.
 * - Forum tier comes from the template manifest (`forumTier`).
 * - Court name is the draft's `court_name` particular (edited in Particulars; the backend matches it
 *   against its High Court catalog in DraftHealthService — that catalog is not exposed over HTTP).
 * - Court format profile is persisted via PATCH /format-profile and drives .docx/.pdf layout.
 */
const ForumSelector = ({ workspaceId, draft, manifest, disabled, onDraftUpdated, onOpenParticulars }) => {
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    const courtName = draft?.filledParticulars?.court_name || '';
    const forumTier = humanizeEnum(manifest?.forumTier);
    const currentProfile = draft?.courtFormatProfile || 'DISTRICT_STANDARD';

    const handleProfileChange = async (e) => {
        const next = e.target.value;
        if (!draft || next === currentProfile) return;
        setIsSaving(true);
        setSaveError(null);
        try {
            const updated = await updateDraftFormatProfile(workspaceId, draft.draftId, next);
            onDraftUpdated?.(updated);
        } catch (err) {
            setSaveError(err?.message || 'Could not update the court format.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <section className="health-card forum-card">
            <header className="health-card-header">
                <Landmark size={14} />
                <strong>Forum</strong>
            </header>

            <dl className="forum-facts">
                <div>
                    <dt>Template forum</dt>
                    <dd>{forumTier || 'Not specified by template'}</dd>
                </div>
                <div>
                    <dt>Court</dt>
                    <dd>
                        {courtName || <span className="muted">Not set</span>}
                        {onOpenParticulars && (
                            <button type="button" className="link-button" onClick={onOpenParticulars}>
                                {courtName ? 'Change' : 'Set in particulars'}
                            </button>
                        )}
                    </dd>
                </div>
            </dl>

            <label className="forum-profile-label" htmlFor="court-format-profile">Court format (used for Word/PDF export)</label>
            <select
                id="court-format-profile"
                className="forum-profile-select"
                value={currentProfile}
                onChange={handleProfileChange}
                disabled={disabled || isSaving || !draft}
            >
                {COURT_FORMAT_PROFILES.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                ))}
            </select>
            {isSaving && <p className="muted small">Saving…</p>}
            {saveError && <p className="error-text small">{saveError}</p>}
        </section>
    );
};

export default ForumSelector;
