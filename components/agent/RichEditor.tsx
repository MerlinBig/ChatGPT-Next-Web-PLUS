"use client";

import { useCallback, useEffect, useRef } from "react";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { exampleSetup } from "prosemirror-example-setup";
import { inputRules } from "prosemirror-inputrules";

import {
  documentSchema,
  headingRule,
  handleTransaction,
} from "@/app/lib/editor/config";
import {
  buildDocumentFromContent,
  buildContentFromDocument,
} from "@/app/lib/editor/functions";

interface RichEditorProps {
  content: string;
  onContentChange?: (markdown: string) => void;
  readOnly?: boolean;
  className?: string;
}

export default function RichEditor({
  content,
  onContentChange,
  readOnly = false,
  className = "",
}: RichEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorView | null>(null);
  const contentRef = useRef(content);

  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSave = useCallback(
    (updatedContent: string, debounce: boolean) => {
      if (!onContentChange) return;
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      if (debounce) {
        saveTimeoutRef.current = setTimeout(() => {
          onContentChange(updatedContent);
        }, 500);
      } else {
        onContentChange(updatedContent);
      }
    },
    [onContentChange],
  );

  // 初始化 ProseMirror
  useEffect(() => {
    if (!containerRef.current || editorRef.current) return;

    const doc = buildDocumentFromContent(content);

    const state = EditorState.create({
      doc,
      plugins: [
        ...exampleSetup({ schema: documentSchema }),
        inputRules({
          rules: [headingRule(1), headingRule(2), headingRule(3), headingRule(4), headingRule(5), headingRule(6)],
        }),
      ],
    });

    const view = new EditorView(containerRef.current, {
      state,
      editable: () => !readOnly,
      dispatchTransaction(transaction) {
        handleTransaction({
          transaction,
          editorRef,
          onSaveContent: handleSave,
        });
      },
    });

    editorRef.current = view;

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      view.destroy();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 外部 content 更新时同步到编辑器
  useEffect(() => {
    if (!editorRef.current) return;
    if (content === contentRef.current) return;
    contentRef.current = content;

    const doc = buildDocumentFromContent(content);
    const tr = editorRef.current.state.tr.replaceWith(
      0,
      editorRef.current.state.doc.content.size,
      doc.content,
    );
    tr.setMeta("no-save", true);
    editorRef.current.dispatch(tr);
  }, [content]);

  return (
    <div
      ref={containerRef}
      className={`prose prose-sm max-w-none dark:prose-invert min-h-[200px] ${className}`}
    />
  );
}
