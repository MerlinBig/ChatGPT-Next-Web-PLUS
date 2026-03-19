import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { sectionKey, section, prompt } = await req.json();
    console.log('[ai-fill] request', { sectionKey, hasSection: !!section, promptSnippet: String(prompt||'').slice(0,120) });
    if (!sectionKey) return NextResponse.json({ ok: false, error: "missing sectionKey" }, { status: 400 });

    const system = `你是报告填写助手。只返回 JSON，不要包含任何多余文字或注释。\n\n规则：\n1) 输入是一个报告分节 JSON(section)，可能包含 title/text/date/image/reports/tables。\n2) 尽可能补全缺失字段，保持合理且不涉敏示例；已存在的非空值一律保留。\n3) image 数组元素为 { path: string, ... }，如无法推断，可给示例路径如 "/static/images/sample.png"。\n4) tables.rows 的每个单元格需是字符串；无法确定时给简短示例，如"示例"或"1"；不要留空。\n5) date 统一用"YYYY年M月D日"格式；文本尽量简短。\n6) 最终仅返回补全后的该分节 JSON 对象(严格 JSON)。`;

    const user = `分节键：${sectionKey}\n用户提示：${prompt || "(无)"}\n请在不改变已有非空值的前提下补全以下分节。\n要求：不得留空字符串，缺失值给合理示例；只返回 JSON 对象。\n分节：\n${JSON.stringify(section || {}, null, 2)}`;

    // 1) 优先通过内部 midllm 代理（SSE）获取模型输出
    let out: any | null = null;
    try {
      const base = req.nextUrl.origin;
      const midBody = {
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: true,
      } as any;
      console.log('[ai-fill] using midllm proxy at', `${base}/api/chat/midllm`);
      const midResp = await fetch(`${base}/api/chat/midllm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(midBody) });
      if (midResp.ok && midResp.body) {
        const reader = midResp.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
        }
        // 从 SSE 中抽取 data: 行文本
        const combined = buf.split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).filter(s => s && s !== "[DONE]").join("");
        console.log('[ai-fill] midllm combined length', combined.length);
        try { out = JSON.parse(combined); } catch { /* 可能模型输出包含解释文本，尝试提取最后一个大括号对象 */
          const m = combined.match(/\{[\s\S]*\}$/);
          if (m) { try { out = JSON.parse(m[0]); } catch {} }
        }
      }
    } catch (e) { console.log('[ai-fill] midllm failed, will fallback', e); }

    // 2) 若内部代理失败，再回退到 OpenAI 直连
    if (out == null) {
      const apiKey = process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY_1;
      if (!apiKey) {
        return NextResponse.json({ ok: true, section: section || {} });
      }
      console.log('[ai-fill] fallback to OpenAI direct');
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: 0.2,
          response_format: { type: "json_object" },
        }),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        return NextResponse.json({ ok: false, error: `LLM 调用失败: ${txt}` }, { status: 500 });
      }
      const j = await resp.json();
      const content = j?.choices?.[0]?.message?.content || "{}";
      try { out = JSON.parse(content); } catch { out = {}; }
    }

    // 约束模型输出到现有 schema，避免生成不存在的键导致前端看不到
    const constrained = constrainToSchema(section || {}, out || {});
    // 将补全内容与原始 section 进行浅层合并（保留原有非空值）
    let merged = mergeSection(section || {}, constrained || {});
    const looksEmpty = (obj:any)=>{
      const s = JSON.stringify(obj||{});
      return s.replace(/\s|""/g, '').length < 4; // 非严格：基本为空
    };
    if (looksEmpty(out)) {
      console.log('[ai-fill] first attempt looks empty, retry with higher temperature');
      try {
        const base = req.nextUrl.origin;
        const midBody2 = { messages: [ { role:'system', content: system }, { role:'user', content: user+"\n请务必填充非空示例值。" } ], stream: true, temperature: 0.7 } as any;
        const midResp2 = await fetch(`${base}/api/chat/midllm`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(midBody2) });
        if (midResp2.ok && midResp2.body){
          const reader = midResp2.body.getReader(); const decoder = new TextDecoder(); let buf=""; while(true){ const {done,value}=await reader.read(); if(done) break; buf += decoder.decode(value,{stream:true}); }
          const combined = buf.split('\n').filter(l=>l.startsWith('data: ')).map(l=>l.slice(6)).filter(s=>s && s!=="[DONE]").join("");
          let out2:any=null; try{ out2 = JSON.parse(combined);}catch{ const m=combined.match(/\{[\s\S]*\}$/); if(m){ try{ out2=JSON.parse(m[0]); }catch{} } }
          if (out2) {
            const constrained2 = constrainToSchema(section || {}, out2 || {});
            merged = mergeSection(section || {}, constrained2 || {});
          }
        }
      } catch(e){ console.log('[ai-fill] retry failed', e); }
    }
    console.log('[ai-fill] constrained keys', Object.keys(constrained||{}));
    console.log('[ai-fill] merged keys', Object.keys(merged||{}));
    return NextResponse.json({ ok: true, section: merged });
  } catch (e: any) {
    console.error('[ai-fill] error', e);
    return NextResponse.json({ ok: false, error: e?.message || "unknown error" }, { status: 500 });
  }
}

function isEmptyStr(v: any) { return typeof v === 'string' && v.trim() === ''; }
function isNil(v: any) { return v === undefined || v === null; }

function mergeSection(base: any, patch: any): any {
  if (!patch || typeof patch !== 'object') return base;
  const out = JSON.parse(JSON.stringify(base || {}));
  const merge = (a: any, b: any) => {
    Object.keys(b || {}).forEach(k => {
      const bv = (a||{})[k];
      const pv = b[k];
      if (pv && typeof pv === 'object' && !Array.isArray(pv)) {
        a[k] = merge(bv && typeof bv === 'object' ? bv : {}, pv);
      } else if (Array.isArray(pv)) {
        // 对于 image/tables/reports 等数组，若原来为空或不存在，直接采用 pv
        if (!Array.isArray(bv) || (Array.isArray(bv) && bv.length === 0)) a[k] = pv;
      } else {
        // 原值为空字符串、undefined、null 时覆盖
        if (isNil(bv) || isEmptyStr(bv)) a[k] = pv;
      }
    });
    return a;
  };
  return merge(out, patch);
}

// 只保留现有 schema 的字段，避免模型生成新键导致前端不显示
function constrainToSchema(base: any, patch: any): any {
  if (!patch || typeof patch !== 'object') return {};
  const out: any = {};
  const allow = (k: string) => ["title","text","date","image","reports","tables"].includes(k);

  if (allow('title') && (patch.title ?? base.title) !== undefined) out.title = patch.title ?? base.title;

  if (allow('text') && base.text && typeof base.text === 'object' && patch.text && typeof patch.text === 'object') {
    out.text = pickDeepByKeys(base.text, patch.text);
  }
  if (allow('date') && base.date && typeof base.date === 'object' && patch.date && typeof patch.date === 'object') {
    out.date = pickDeepByKeys(base.date, patch.date);
  }

  if (allow('image') && base.image && typeof base.image === 'object' && patch.image && typeof patch.image === 'object') {
    const o: any = {}; const labels = Object.keys(base.image||{});
    labels.forEach(lbl => {
      const arr = Array.isArray(patch.image?.[lbl]) ? patch.image[lbl] : patch.image?.[lbl] ? [patch.image[lbl]] : [];
      if (arr && arr.length) {
        o[lbl] = arr.map((it:any)=> ({ path: String(it?.path ?? '').toString(), ...(it||{}) })).filter((x:any)=> 'path' in x);
      }
    });
    if (Object.keys(o).length) out.image = o;
  }

  if (allow('tables') && Array.isArray(base.tables) && Array.isArray(patch.tables)) {
    out.tables = base.tables.map((tb:any, i:number) => {
      const ptb = patch.tables?.[i] || {};
      const cols: string[] = Array.isArray(tb.columns) ? tb.columns : [];
      const rows: any[] = Array.isArray(ptb.rows) ? ptb.rows : [];
      return {
        name: tb.name,
        columns: cols,
        rows: rows.map(r => {
          const o:any = {}; cols.forEach(c=> o[c] = String(r?.[c] ?? '')); return o;
        })
      };
    });
  }

  if (allow('reports') && Array.isArray(base.reports) && Array.isArray(patch.reports)) {
    out.reports = patch.reports.map((r:any, idx:number)=>{
      const br = base.reports?.[idx] || {};
      const o:any = {};
      if (br.text && r.text) o.text = pickDeepByKeys(br.text, r.text);
      if (br.date && r.date) o.date = pickDeepByKeys(br.date, r.date);
      if (br.image && r.image) {
        const im:any = {}; Object.keys(br.image||{}).forEach(lbl=>{ if (Array.isArray(r.image?.[lbl])) im[lbl] = r.image[lbl].map((it:any)=> ({ path: String(it?.path ?? '') })); });
        if (Object.keys(im).length) o.image = im;
      }
      return o;
    });
  }
  return out;
}

function pickDeepByKeys(schema: any, data: any): any {
  if (!schema || typeof schema !== 'object') return {};
  const o: any = {};
  Object.keys(schema).forEach(k => {
    const sv = schema[k]; const dv = data?.[k];
    if (typeof sv === 'object' && sv !== null) {
      const child = pickDeepByKeys(sv, dv || {});
      if (Object.keys(child).length) o[k] = child;
    } else if (dv !== undefined) {
      o[k] = dv;
    }
  });
  return o;
}
