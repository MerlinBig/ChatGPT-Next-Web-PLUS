import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { EditorView } from 'prosemirror-view';

/** 纠错项输入（来自 AI 返回） */
export interface CorrectionInput {
  offset: number;
  length: number;
  original: string;
  corrected: string;
  type: 'typo' | 'grammar' | 'style' | 'redundancy';
}

/** 映射到文档位置后的纠错项 */
export interface UICorrection {
  id: string;
  offset: number;
  length: number;
  original: string;
  corrected: string;
  type: 'typo' | 'grammar' | 'style' | 'redundancy';
  selectionStart: number;
  selectionEnd: number;
}

type Position = {
  start: number;
  end: number;
};

/**
 * Find ALL occurrences of searchText in the document.
 */
function findAllOccurrences(doc: Node, searchText: string): Position[] {
  const results: Position[] = [];

  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      let idx = 0;
      while (idx < node.text.length) {
        const found = node.text.indexOf(searchText, idx);
        if (found === -1) break;
        results.push({
          start: pos + found,
          end: pos + found + searchText.length,
        });
        idx = found + 1;
      }
    }
  });

  return results;
}

/**
 * 将 AI 返回的纠错项映射到 ProseMirror 文档位置。
 * 通过 original 文本搜索所有匹配，避免重复分配。
 */
export function projectCorrections(
  doc: Node,
  corrections: CorrectionInput[],
): UICorrection[] {
  const usedPositions = new Set<string>();

  return corrections.map((correction, index) => {
    const occurrences = findAllOccurrences(doc, correction.original);

    // Filter out already-used positions
    const available = occurrences.filter(
      (p) => !usedPositions.has(`${p.start}-${p.end}`),
    );

    if (available.length === 0) {
      return {
        ...correction,
        id: `correction-${index}`,
        selectionStart: -1,
        selectionEnd: -1,
      };
    }

    // Pick the first available occurrence (document order)
    const pos = available[0];
    usedPositions.add(`${pos.start}-${pos.end}`);

    return {
      ...correction,
      id: `correction-${index}`,
      selectionStart: pos.start,
      selectionEnd: pos.end,
    };
  });
}

/**
 * 根据 UICorrection 列表创建 ProseMirror 内联装饰。
 */
export function createCorrectionDecorations(
  corrections: UICorrection[],
  view: EditorView,
): DecorationSet {
  const decorations: Decoration[] = [];

  for (const correction of corrections) {
    // Only create decoration if we have a valid range
    if (
      correction.selectionStart >= 0 &&
      correction.selectionEnd > correction.selectionStart
    ) {
      decorations.push(
        Decoration.inline(correction.selectionStart, correction.selectionEnd, {
          class: 'correction-highlight',
          'data-correction-id': correction.id,
        }),
      );
    }
  }

  return DecorationSet.create(view.state.doc, decorations);
}

export const correctionsPluginKey = new PluginKey('corrections');

export const correctionsPlugin = new Plugin({
  key: correctionsPluginKey,
  state: {
    init() {
      return { decorations: DecorationSet.empty, selected: null };
    },
    apply(tr, state) {
      const newDecorations = tr.getMeta(correctionsPluginKey);
      if (newDecorations) {
        return newDecorations;
      }

      return {
        decorations: state.decorations.map(tr.mapping, tr.doc),
        selected: state.selected,
      };
    },
  },
  props: {
    decorations(state) {
      return this.getState(state)?.decorations ?? DecorationSet.empty;
    },
    handleDOMEvents: {
      mousedown(_view, event) {
        const target = event.target as HTMLElement;
        if (target.closest('.correction-highlight')) {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
  },
});
