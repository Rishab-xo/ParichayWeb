import React from 'react';

/**
 * Shared Structured IRAC Brief view for authority drawers across JudgmentsPage and InspectorRightPane.
 */
export const JudgmentIracBriefView = ({ iracBrief }) => {
  const facts = iracBrief?.facts?.trim() || '';
  const issuesFramed = Array.isArray(iracBrief?.issuesFramed) ? iracBrief.issuesFramed : [];
  const provisionsCited = Array.isArray(iracBrief?.provisionsCited) ? iracBrief.provisionsCited : [];
  const ratioDecidendi = iracBrief?.ratioDecidendi?.trim() || '';
  const finalOrderHeld = iracBrief?.finalOrderHeld?.trim() || '';

  const hasAnyContent =
    Boolean(facts) ||
    issuesFramed.length > 0 ||
    provisionsCited.length > 0 ||
    Boolean(ratioDecidendi) ||
    Boolean(finalOrderHeld);

  if (!hasAnyContent) {
    return (
      <div className="irac-content-view">
        <div className="irac-block">
          <span className="irac-label">IRAC Brief Pending:</span>
          <p>
            A structured IRAC brief has not been generated for this authority yet. Switch to{' '}
            <strong>In-App Full Text</strong> or <strong>Related</strong> to read the judgment and
            citation network.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="irac-content-view">
      {facts && (
        <div className="irac-block">
          <span className="irac-label">Facts:</span>
          <p>{facts}</p>
        </div>
      )}

      {issuesFramed.length > 0 && (
        <div className="irac-block">
          <span className="irac-label">Issues Framed:</span>
          <ul>
            {issuesFramed.map((iss, i) => (
              <li key={i}>{iss}</li>
            ))}
          </ul>
        </div>
      )}

      {provisionsCited.length > 0 && (
        <div className="irac-block">
          <span className="irac-label">Statutes &amp; Provisions Cited:</span>
          <div className="prov-tags">
            {provisionsCited.map((p, i) => (
              <span key={i} className="prov-pill">
                {p}
              </span>
            ))}
          </div>
        </div>
      )}

      {ratioDecidendi && (
        <div className="irac-block ratio-box">
          <span className="irac-label" style={{ color: '#047857' }}>
            Ratio Decidendi:
          </span>
          <p>
            <strong>{ratioDecidendi}</strong>
          </p>
        </div>
      )}

      {finalOrderHeld && (
        <div className="irac-block">
          <span className="irac-label">Final Order Held:</span>
          <p>{finalOrderHeld}</p>
        </div>
      )}
    </div>
  );
};

export default JudgmentIracBriefView;
