import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
} from 'prosemirror-markdown';
import type { Node } from 'prosemirror-model';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';

import { documentSchema } from './config';

/** 从 markdown 文本构建 ProseMirror 文档 */
export const buildDocumentFromContent = (content: string) => {
  return defaultMarkdownParser.parse(content) ?? documentSchema.node('doc', null, [
    documentSchema.node('paragraph'),
  ]);
};

/** 从 ProseMirror 文档序列化为 markdown 文本 */
export const buildContentFromDocument = (document: Node) => {
  return defaultMarkdownSerializer.serialize(document);
};

/** 通用高亮装饰 — 用于纠错、建议等 */
export interface HighlightItem {
  id: string;
  selectionStart: number;
  selectionEnd: number;
}

export const createHighlightDecorations = (
  items: HighlightItem[],
  view: EditorView,
  className = 'correction-highlight',
) => {
  const decorations: Decoration[] = [];

  for (const item of items) {
    if (item.selectionStart > 0 || item.selectionEnd > 0) {
      decorations.push(
        Decoration.inline(item.selectionStart, item.selectionEnd, {
          class: className,
          'data-highlight-id': item.id,
        }),
      );
    }
  }

  return DecorationSet.create(view.state.doc, decorations);
};

/** 在 ProseMirror 文档中查找文本位置 */
export function findPositionsInDoc(
  doc: Node,
  searchText: string,
): { start: number; end: number } | null {
  let positions: { start: number; end: number } | null = null;

  doc.nodesBetween(0, doc.content.size, (node, pos) => {
    if (node.isText && node.text) {
      const index = node.text.indexOf(searchText);
      if (index !== -1) {
        positions = {
          start: pos + index,
          end: pos + index + searchText.length,
        };
        return false;
      }
    }
    return true;
  });

  return positions;
}
