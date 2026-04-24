"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { Decoration, DecorationSet } from "prosemirror-view";
import { Plugin, PluginKey } from "prosemirror-state";
import { exampleSetup } from "prosemirror-example-setup";
import { inputRules } from "prosemirror-inputrules";

import { documentSchema, headingRule } from "@/app/lib/editor/config";
import {
  buildDocumentFromContent,
  buildContentFromDocument,
} from "@/app/lib/editor/functions";
import {
  correctionsPlugin,
  correctionsPluginKey,
  projectCorrections,
  createCorrectionDecorations,
} from "@/app/lib/editor/corrections";
import type {
  UICorrection,
  CorrectionInput,
} from "@/app/lib/editor/corrections";

export interface SelectionInfo {
  text: string;
  from: number;
  to: number;
}

export interface PolishEditorHandle {
  replaceRange: (from: number, to: number, text: string) => void;
  scrollToHeading: (headingText: string) => void;
  highlightHeading: (headingText: string | null) => void;
  scrollToCorrection: (id: string) => void;
}

interface PolishEditorProps {
  content: string;
  onContentChange: (content: string) => void;
  corrections: CorrectionInput[];
  onCorrectionAccept: (id: string) => void;
  onCorrectionReject: (id: string) => void;
  onSelectionChange?: (selection: SelectionInfo) => void;
  readOnly?: boolean;
}

/* Chapter highlight plugin */
const chapterHighlightKey = new PluginKey("chapterHighlight");
const chapterHighlightPlugin = new Plugin({
  key: chapterHighlightKey,
  state: {
    init() {
      return DecorationSet.empty;
    },
    apply(tr, decorations) {
      const meta = tr.getMeta(chapterHighlightKey);
      if (meta !== undefined) return meta;
      return decorations.map(tr.mapping, tr.doc);
    },
  },
  props: {
    decorations(state) {
      return chapterHighlightKey.getState(state) ?? DecorationSet.empty;
    },
  },
});

const PolishEditor = forwardRef<PolishEditorHandle, PolishEditorProps>(
  function PolishEditor(
    {
      content,
      onContentChange,
      corrections,
      onCorrectionAccept,
      onCorrectionReject,
      onSelectionChange,
      readOnly,
    },
    ref
  ) {
    const editorRef = useRef<EditorView | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [popup, setPopup] = useState<{
      correction: UICorrection;
      x: number;
      y: number;
    } | null>(null);
    const projectedRef = useRef<UICorrection[]>([]);

    /* --- find a heading node by text --- */
    const findHeadingNode = useCallback(
      (headingText: string): { pos: number; end: number } | null => {
        const view = editorRef.current;
        if (!view) return null;
        let result: { pos: number; end: number } | null = null;
        view.state.doc.descendants((node, pos) => {
          if (result) return false;
          if (node.isTextblock) {
            const text = node.textContent;
            if (text.includes(headingText)) {
              result = { pos, end: pos + node.nodeSize };
              return false;
            }
          }
        });
        return result;
      },
      []
    );

    // Expose imperative methods
    useImperativeHandle(ref, () => ({
      replaceRange(from: number, to: number, text: string) {
        const view = editorRef.current;
        if (!view) return;
        const tr = view.state.tr.replaceWith(
          from,
          to,
          view.state.schema.text(text)
        );
        tr.setMeta("no-debounce", true);
        view.dispatch(tr);
      },

      scrollToHeading(headingText: string) {
        const found = findHeadingNode(headingText);
        if (!found) return;
        const view = editorRef.current;
        if (!view) return;
        const coords = view.coordsAtPos(found.pos);
        const scrollEl = containerRef.current;
        if (scrollEl && coords) {
          const rect = scrollEl.getBoundingClientRect();
          scrollEl.scrollTo({
            top: scrollEl.scrollTop + coords.top - rect.top - 40,
            behavior: "smooth",
          });
        }
      },

      highlightHeading(headingText: string | null) {
        const view = editorRef.current;
        if (!view) return;

        if (!headingText) {
          // Clear highlight
          view.dispatch(
            view.state.tr.setMeta(chapterHighlightKey, DecorationSet.empty)
          );
          return;
        }

        const found = findHeadingNode(headingText);
        if (!found) return;

        const deco = DecorationSet.create(view.state.doc, [
          Decoration.node(found.pos, found.end, {
            class: "chapter-highlight",
          }),
        ]);
        view.dispatch(view.state.tr.setMeta(chapterHighlightKey, deco));
      },

      scrollToCorrection(id: string) {
        const view = editorRef.current;
        if (!view) return;
        const correction = projectedRef.current.find((c) => c.id === id);
        if (!correction || correction.selectionStart < 0) return;
        const coords = view.coordsAtPos(correction.selectionStart);
        const scrollEl = containerRef.current;
        if (scrollEl && coords) {
          const rect = scrollEl.getBoundingClientRect();
          scrollEl.scrollTo({
            top: scrollEl.scrollTop + coords.top - rect.top - 80,
            behavior: "smooth",
          });
        }
      },
    }));

    // Initialize editor
    useEffect(() => {
      if (!containerRef.current || editorRef.current) return;

      const doc = buildDocumentFromContent(content);

      const headingRules = inputRules({
        rules: [
          headingRule(1),
          headingRule(2),
          headingRule(3),
          headingRule(4),
          headingRule(5),
          headingRule(6),
        ],
      });

      const state = EditorState.create({
        doc,
        plugins: [
          ...exampleSetup({ schema: documentSchema, menuBar: false }),
          headingRules,
          correctionsPlugin,
          chapterHighlightPlugin,
        ],
      });

      const view = new EditorView(containerRef.current, {
        state,
        editable: () => !readOnly,
        dispatchTransaction(transaction) {
          const newState = view.state.apply(transaction);
          view.updateState(newState);

          // Track selection
          const { from, to } = newState.selection;
          if (from !== to) {
            const selectedText = newState.doc.textBetween(from, to, " ");
            onSelectionChange?.({ text: selectedText, from, to });
          } else {
            onSelectionChange?.({ text: "", from, to });
          }

          if (transaction.docChanged) {
            const updatedContent = buildContentFromDocument(newState.doc);
            onContentChange(updatedContent);
          }
        },
        handleClick(view, _pos, event) {
          const target = event.target as HTMLElement;
          const highlight = target.closest(
            ".correction-highlight"
          ) as HTMLElement | null;

          if (highlight) {
            const correctionId = highlight.getAttribute("data-correction-id");
            const correction = projectedRef.current.find(
              (c) => c.id === correctionId
            );

            if (correction) {
              const rect = highlight.getBoundingClientRect();
              setPopup({
                correction,
                x: rect.left,
                y: rect.bottom + 4,
              });
            }
            return true;
          }

          setPopup(null);
          return false;
        },
      });

      editorRef.current = view;

      return () => {
        view.destroy();
        editorRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync content changes from parent
    useEffect(() => {
      const view = editorRef.current;
      if (!view) return;

      const currentContent = buildContentFromDocument(view.state.doc);
      if (currentContent !== content) {
        const doc = buildDocumentFromContent(content);
        const newState = EditorState.create({
          doc,
          plugins: view.state.plugins,
        });
        view.updateState(newState);
      }
    }, [content]);

    // Update decorations when corrections change
    useEffect(() => {
      const view = editorRef.current;
      if (!view) return;

      if (corrections.length === 0) {
        projectedRef.current = [];
        view.dispatch(
          view.state.tr.setMeta(correctionsPluginKey, {
            decorations: createCorrectionDecorations([], view),
            selected: null,
          })
        );
        return;
      }

      const projected = projectCorrections(view.state.doc, corrections);
      projectedRef.current = projected;

      const decorations = createCorrectionDecorations(projected, view);
      const tr = view.state.tr.setMeta(correctionsPluginKey, {
        decorations,
        selected: null,
      });
      view.dispatch(tr);
    }, [corrections]);

    const handleAccept = useCallback(
      (correction: UICorrection) => {
        const view = editorRef.current;
        if (!view) return;

        const tr = view.state.tr.replaceWith(
          correction.selectionStart,
          correction.selectionEnd,
          view.state.schema.text(correction.corrected)
        );
        tr.setMeta("no-debounce", true);
        view.dispatch(tr);

        setPopup(null);
        onCorrectionAccept(correction.id);
      },
      [onCorrectionAccept]
    );

    const handleReject = useCallback(
      (correction: UICorrection) => {
        setPopup(null);
        onCorrectionReject(correction.id);
      },
      [onCorrectionReject]
    );

    return (
      <div className="relative h-full flex flex-col">
        <style>{`
          .correction-highlight {
            background-color: #fef08a;
            border-bottom: 2px solid #eab308;
            cursor: pointer;
            transition: background-color 0.15s;
          }
          .correction-highlight:hover {
            background-color: #fde047;
          }
          .chapter-highlight {
            background-color: #dbeafe;
            border-left: 3px solid #3b82f6;
            transition: background-color 0.3s;
          }
          .correction-popup {
            position: fixed;
            z-index: 50;
            background: white;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            padding: 12px;
            min-width: 240px;
            max-width: 360px;
          }
          .ProseMirror {
            min-height: 100%;
            padding: 16px 20px;
            outline: none;
            font-size: 15px;
            line-height: 1.7;
          }
          .ProseMirror p {
            margin-bottom: 0.5em;
          }
          .ProseMirror h1, .ProseMirror h2, .ProseMirror h3 {
            font-weight: 600;
            margin-top: 1em;
            margin-bottom: 0.5em;
          }
        `}</style>

        <div
          ref={containerRef}
          className="flex-1 overflow-auto border rounded-lg bg-white"
        />

        {popup && (
          <div
            className="correction-popup"
            style={{ left: popup.x, top: popup.y }}
          >
            <div className="text-xs text-gray-500 mb-1">
              {popup.correction.type === "typo" && "错别字"}
              {popup.correction.type === "grammar" && "语法"}
              {popup.correction.type === "style" && "风格"}
              {popup.correction.type === "redundancy" && "冗余"}
            </div>
            <div className="flex items-center gap-2 mb-2 text-sm">
              <span className="line-through text-red-500">
                {popup.correction.original}
              </span>
              <span className="text-gray-400">&rarr;</span>
              <span className="text-green-600 font-medium">
                {popup.correction.corrected}
              </span>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                className="px-3 py-1 text-xs rounded bg-gray-100 hover:bg-gray-200 text-gray-600"
                onClick={() => handleReject(popup.correction)}
              >
                忽略
              </button>
              <button
                className="px-3 py-1 text-xs rounded bg-green-500 hover:bg-green-600 text-white"
                onClick={() => handleAccept(popup.correction)}
              >
                接受
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

export default PolishEditor;
