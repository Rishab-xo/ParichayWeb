import { memo, useCallback, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { Lock, Unlock, Pencil, Sparkles, AlertTriangle, RefreshCw } from 'lucide-react';
import BlockTipTapEditor from './BlockTipTapEditor';

const MARKDOWN_REMARK = [remarkGfm];
const MARKDOWN_REHYPE = [rehypeSanitize];

const ALIGN_CLASS = {
    LEFT: 'align-left',
    CENTER: 'align-center',
    RIGHT: 'align-right',
    JUSTIFY: 'align-justify',
};

const HEADING_TYPES = new Set(['CAUSE_TITLE', 'SUBJECT_TITLE', 'HEADING']);

function BlockStatusChip({ status }) {
    if (status === 'PENDING_AI') {
        return <span className="block-status-chip pending">Awaiting AI draft</span>;
    }
    if (status === 'POPULATING') {
        return (
            <span className="block-status-chip populating">
                <RefreshCw size={11} className="animate-spin" /> Drafting…
            </span>
        );
    }
    if (status === 'FAILED') {
        return (
            <span className="block-status-chip failed">
                <AlertTriangle size={11} /> Generation failed
            </span>
        );
    }
    return null;
}

/**
 * Read-only fallback for legacy drafts that have no canonical documentBlocks yet.
 */
function LegacyMarkdownView({ markdown, onRequestAiGeneration }) {
    return (
        <ReactMarkdown
            remarkPlugins={MARKDOWN_REMARK}
            rehypePlugins={MARKDOWN_REHYPE}
            components={{
                p: (mdProps) => {
                    const { children } = mdProps;
                    const props = { ...mdProps };
                    delete props.node;
                    delete props.children;
                    const content = String(children);
                    if (content.includes('[FILL:')) {
                        return <p className="legal-para has-fill" {...props}>{children}</p>;
                    }
                    if (content.includes('[AI DRAFT BLOCK:')) {
                        return (
                            <div className="ai-block-callout">
                                <div className="ai-block-header">
                                    <Sparkles size={14} />
                                    <span>Isolated Narrative AI Block</span>
                                </div>
                                <p {...props}>{children}</p>
                                {onRequestAiGeneration && (
                                    <button type="button" className="btn-trigger-ai-block" onClick={onRequestAiGeneration}>
                                        Draft this block now
                                    </button>
                                )}
                            </div>
                        );
                    }
                    return <p className="legal-para" {...props}>{children}</p>;
                },
            }}
        >
            {markdown || ''}
        </ReactMarkdown>
    );
}

/**
 * Isolated document canvas. Receives only block data + stable callbacks, and is memoized, so sidebar
 * tabs, health badges and polling progress never re-render it (or the TipTap instance inside it).
 * The editing engine lives in BlockTipTapEditor and can be swapped (e.g. for an OOXML editor)
 * without touching the studio: the contract is rawContent in, rawContent out, per blockId.
 *
 * @param {{
 *   blocks: Array<object>,
 *   legacyMarkdown?: string,
 *   readOnly?: boolean,
 *   onBlockSave: (blockId: string, rawContent: string) => Promise<void>,
 *   onToggleBlockLock?: (block: object) => void,
 *   onRefineBlock?: (aiBlockKey: string) => void,
 *   onRequestAiGeneration?: () => void,
 * }} props
 */
const DraftEditorCanvas = ({
    blocks,
    legacyMarkdown,
    readOnly = false,
    onBlockSave,
    onToggleBlockLock,
    onRefineBlock,
    onRequestAiGeneration,
}) => {
    const [editingBlockId, setEditingBlockId] = useState(null);

    const handleCancel = useCallback(() => setEditingBlockId(null), []);

    const handleSave = useCallback(async (blockId, rawContent) => {
        await onBlockSave(blockId, rawContent);
        setEditingBlockId((current) => (current === blockId ? null : current));
    }, [onBlockSave]);

    if (!blocks || blocks.length === 0) {
        return <LegacyMarkdownView markdown={legacyMarkdown} onRequestAiGeneration={readOnly ? null : onRequestAiGeneration} />;
    }

    return (
        <div className="draft-block-canvas">
            {blocks.map((block) => {
                const isEditing = !readOnly && editingBlockId === block.blockId;
                const isAiSection = block.type === 'AI_SECTION';
                const alignClass = ALIGN_CLASS[block.align] || 'align-left';
                const blockBusy = block.status === 'POPULATING';

                return (
                    <div
                        key={block.blockId}
                        className={[
                            'draft-block',
                            `type-${String(block.type || 'PARAGRAPH').toLowerCase()}`,
                            alignClass,
                            HEADING_TYPES.has(block.type) ? 'is-heading' : '',
                            isAiSection ? 'is-ai-section' : '',
                            block.locked ? 'is-locked' : '',
                            isEditing ? 'is-editing' : '',
                        ].filter(Boolean).join(' ')}
                        data-block-id={block.blockId}
                    >
                        {(isAiSection || block.locked) && (
                            <div className="draft-block-meta">
                                {isAiSection && (
                                    <span className="draft-block-label">
                                        <Sparkles size={11} /> {block.title || block.aiBlockKey || 'AI section'}
                                    </span>
                                )}
                                {block.locked && (
                                    <span className="draft-block-locked"><Lock size={11} /> Locked</span>
                                )}
                                <BlockStatusChip status={block.status} />
                            </div>
                        )}

                        {isEditing ? (
                            <BlockTipTapEditor
                                initialRawContent={block.rawContent}
                                onSave={(raw) => handleSave(block.blockId, raw)}
                                onCancel={handleCancel}
                            />
                        ) : (
                            <div className="draft-block-body">
                                {block.resolvedContent ? (
                                    <ReactMarkdown remarkPlugins={MARKDOWN_REMARK} rehypePlugins={MARKDOWN_REHYPE}>
                                        {block.resolvedContent}
                                    </ReactMarkdown>
                                ) : (
                                    <p className="draft-block-empty">
                                        {isAiSection ? 'This section has not been drafted yet.' : '—'}
                                    </p>
                                )}
                            </div>
                        )}

                        {!readOnly && !isEditing && !blockBusy && (
                            <div className="draft-block-actions">
                                <button type="button" title="Edit block" onClick={() => setEditingBlockId(block.blockId)}>
                                    <Pencil size={12} /> Edit
                                </button>
                                {isAiSection && block.aiBlockKey && onRefineBlock && (
                                    <button type="button" title="Refine with AI" onClick={() => onRefineBlock(block.aiBlockKey)}>
                                        <Sparkles size={12} /> Refine
                                    </button>
                                )}
                                {isAiSection && onToggleBlockLock && (
                                    <button
                                        type="button"
                                        title={block.locked ? 'Unlock (allow AI regeneration)' : 'Lock (protect from AI regeneration)'}
                                        onClick={() => onToggleBlockLock(block)}
                                    >
                                        {block.locked ? <Unlock size={12} /> : <Lock size={12} />}
                                        {block.locked ? 'Unlock' : 'Lock'}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

export default memo(DraftEditorCanvas);
