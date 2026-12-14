import { useCallback, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

/**
 * Plain-text TipTap configuration. Block rawContent is persisted as text (including `{{FACT:key}}`
 * placeholders and any literal markdown), so every rich mark / node is disabled: what the advocate
 * types is exactly what is saved. This keeps the round-trip lossless and the editor engine swappable.
 */
const PLAIN_TEXT_EXTENSIONS = [
    StarterKit.configure({
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        gapcursor: false,
        heading: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        trailingNode: false,
        underline: false,
    }),
];

/** rawContent -> TipTap JSON: one paragraph per line (empty lines preserved). */
function rawContentToDoc(rawContent) {
    const lines = String(rawContent ?? '').replace(/\r\n?/g, '\n').split('\n');
    return {
        type: 'doc',
        content: lines.map((line) => (line
            ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
            : { type: 'paragraph' })),
    };
}

/** TipTap -> rawContent: paragraphs joined by single newlines (exact inverse of rawContentToDoc). */
function editorToRawContent(editor) {
    return editor.getText({ blockSeparator: '\n' });
}

/**
 * Single-block TipTap editor. Mounted only while a block is being edited, so at most one
 * ProseMirror instance exists and nothing outside the edited block re-renders on keystrokes.
 */
const BlockTipTapEditor = ({ initialRawContent, onSave, onCancel }) => {
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    const editor = useEditor({
        extensions: PLAIN_TEXT_EXTENSIONS,
        content: rawContentToDoc(initialRawContent),
        immediatelyRender: true,
        shouldRerenderOnTransaction: false,
        autofocus: 'end',
    });

    const handleSave = useCallback(async () => {
        if (!editor || isSaving) return;
        const nextRaw = editorToRawContent(editor);
        if (nextRaw === String(initialRawContent ?? '').replace(/\r\n?/g, '\n')) {
            onCancel();
            return;
        }
        setIsSaving(true);
        setSaveError(null);
        try {
            await onSave(nextRaw);
        } catch (err) {
            setSaveError(err?.message || 'Could not save this block.');
            setIsSaving(false);
        }
    }, [editor, initialRawContent, isSaving, onCancel, onSave]);

    return (
        <div className="block-tiptap-editor">
            <EditorContent editor={editor} className="block-tiptap-content" />
            {saveError && <p className="block-save-error">{saveError}</p>}
            <div className="block-editor-actions">
                <button type="button" className="btn-block-cancel" onClick={onCancel} disabled={isSaving}>
                    Cancel
                </button>
                <button type="button" className="btn-block-save" onClick={handleSave} disabled={isSaving || !editor}>
                    {isSaving ? 'Saving…' : 'Save block'}
                </button>
            </div>
        </div>
    );
};

export default BlockTipTapEditor;
