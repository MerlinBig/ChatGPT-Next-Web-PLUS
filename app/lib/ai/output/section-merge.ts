/**
 * 报告分节数据合并与约束工具
 * 从原 ai-fill/route.ts 中提取的核心业务逻辑
 */

function isEmptyStr(v: unknown) {
  return typeof v === 'string' && v.trim() === '';
}
function isNil(v: unknown) {
  return v === undefined || v === null;
}

function pickDeepByKeys(schema: any, data: any): any {
  if (!schema || typeof schema !== 'object') return {};
  const o: any = {};
  Object.keys(schema).forEach((k) => {
    const sv = schema[k];
    const dv = data?.[k];
    if (typeof sv === 'object' && sv !== null) {
      const child = pickDeepByKeys(sv, dv || {});
      if (Object.keys(child).length) o[k] = child;
    } else if (dv !== undefined) {
      o[k] = dv;
    }
  });
  return o;
}

/**
 * 将 AI 输出约束到现有 schema 的字段，避免模型生成新键导致前端不显示
 */
export function constrainToSchema(base: any, patch: any): any {
  if (!patch || typeof patch !== 'object') return {};
  const out: any = {};
  const allow = (k: string) =>
    ['title', 'text', 'date', 'image', 'reports', 'tables'].includes(k);

  if (allow('title') && (patch.title ?? base.title) !== undefined)
    out.title = patch.title ?? base.title;

  if (
    allow('text') &&
    base.text &&
    typeof base.text === 'object' &&
    patch.text &&
    typeof patch.text === 'object'
  ) {
    out.text = pickDeepByKeys(base.text, patch.text);
  }
  if (
    allow('date') &&
    base.date &&
    typeof base.date === 'object' &&
    patch.date &&
    typeof patch.date === 'object'
  ) {
    out.date = pickDeepByKeys(base.date, patch.date);
  }

  if (
    allow('image') &&
    base.image &&
    typeof base.image === 'object' &&
    patch.image &&
    typeof patch.image === 'object'
  ) {
    const o: any = {};
    const labels = Object.keys(base.image || {});
    labels.forEach((lbl) => {
      const arr = Array.isArray(patch.image?.[lbl])
        ? patch.image[lbl]
        : patch.image?.[lbl]
          ? [patch.image[lbl]]
          : [];
      if (arr && arr.length) {
        o[lbl] = arr
          .map((it: any) => ({
            path: String(it?.path ?? '').toString(),
            ...(it || {}),
          }))
          .filter((x: any) => 'path' in x);
      }
    });
    if (Object.keys(o).length) out.image = o;
  }

  if (
    allow('tables') &&
    Array.isArray(base.tables) &&
    Array.isArray(patch.tables)
  ) {
    out.tables = base.tables.map((tb: any, i: number) => {
      const ptb = patch.tables?.[i] || {};
      const cols: string[] = Array.isArray(tb.columns) ? tb.columns : [];
      const rows: any[] = Array.isArray(ptb.rows) ? ptb.rows : [];
      return {
        name: tb.name,
        columns: cols,
        rows: rows.map((r) => {
          const o: any = {};
          cols.forEach((c) => (o[c] = String(r?.[c] ?? '')));
          return o;
        }),
      };
    });
  }

  if (
    allow('reports') &&
    Array.isArray(base.reports) &&
    Array.isArray(patch.reports)
  ) {
    out.reports = patch.reports.map((r: any, idx: number) => {
      const br = base.reports?.[idx] || {};
      const o: any = {};
      if (br.text && r.text) o.text = pickDeepByKeys(br.text, r.text);
      if (br.date && r.date) o.date = pickDeepByKeys(br.date, r.date);
      if (br.image && r.image) {
        const im: any = {};
        Object.keys(br.image || {}).forEach((lbl) => {
          if (Array.isArray(r.image?.[lbl]))
            im[lbl] = r.image[lbl].map((it: any) => ({
              path: String(it?.path ?? ''),
            }));
        });
        if (Object.keys(im).length) o.image = im;
      }
      return o;
    });
  }
  return out;
}

/**
 * 将 AI 补全内容与原始 section 进行浅层合并（保留原有非空值）
 */
export function mergeSection(base: any, patch: any): any {
  if (!patch || typeof patch !== 'object') return base;
  const out = JSON.parse(JSON.stringify(base || {}));
  const merge = (a: any, b: any) => {
    Object.keys(b || {}).forEach((k) => {
      const bv = (a || {})[k];
      const pv = b[k];
      if (pv && typeof pv === 'object' && !Array.isArray(pv)) {
        a[k] = merge(bv && typeof bv === 'object' ? bv : {}, pv);
      } else if (Array.isArray(pv)) {
        if (!Array.isArray(bv) || (Array.isArray(bv) && bv.length === 0))
          a[k] = pv;
      } else {
        if (isNil(bv) || isEmptyStr(bv)) a[k] = pv;
      }
    });
    return a;
  };
  return merge(out, patch);
}
