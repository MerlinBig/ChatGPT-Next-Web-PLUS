"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Props = {
  jsonObj: any;
  onApply: (next: any) => void;
};

function clone(o:any){ return JSON.parse(JSON.stringify(o||{})); }

export default function StructuredEditor({ jsonObj, onApply }: Props) {
  const [draft, setDraft] = useState<any>(clone(jsonObj));

  function set(path: (string|number)[], val:any){
    const next = clone(draft); let cur=next; for(let i=0;i<path.length-1;i++){ const k=path[i]; if(!cur[k]||typeof cur[k]!=="object") cur[k]=typeof path[i+1]==="number"?[]:{}; cur=cur[k]; } cur[path[path.length-1]] = val; setDraft(next); onApply(next);
  }
  function del(path:(string|number)[]){ const next=clone(draft); let cur=next; for(let i=0;i<path.length-1;i++){ const k=path[i]; if(!cur[k]||typeof cur[k]!=="object") return; cur=cur[k]; } delete cur[path[path.length-1]]; setDraft(next); onApply(next); }

  const sectionKeys = useMemo(()=> Object.keys(draft||{}), [draft]);

  return (
    <div className="space-y-3">
      <div className="text-xs text-gray-600">仅展示关键信息：title、text、image 分组、tables.columns、reports 原型</div>
      <div className="max-h-[65vh] overflow-auto space-y-3">
        {sectionKeys.map((secKey)=>{
          const sec = draft[secKey]; if(!sec || typeof sec!=="object") return null;
          return (
            <div key={secKey} className="border rounded p-3 space-y-3">
              <div className="text-sm font-medium mb-1">[{secKey}]</div>
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <div className="text-xs text-gray-600">title</div>
                <Input value={sec.title || ""} onChange={e=>set([secKey,"title"], e.target.value)} />
              </div>
              {sec.text && (
                <div className="space-y-2">
                  <div className="text-xs text-gray-600">text</div>
                  {Object.keys(sec.text).map((k)=> (
                    <div key={k} className="grid grid-cols-[1fr_100px] items-center gap-2">
                      <Input defaultValue={k} onBlur={e=>{ const nk=e.target.value.trim(); if(!nk||nk===k) return; const v=sec.text[k]; const next=clone(sec.text); delete next[k]; next[nk]=v; set([secKey,"text"], next); }} />
                      <Button size="sm" variant="outline" onClick={()=>{ const next=clone(sec.text); delete next[k]; set([secKey,"text"], next); }}>删除</Button>
                    </div>
                  ))}
                  <Button size="sm" onClick={()=>{ const next=clone(sec.text||{}); let i=1; let name="新字段"; while(next[name]) name = `新字段${i++}`; next[name]=""; set([secKey,"text"], next); }}>+ 添加字段</Button>
                </div>
              )}
              {sec.image && (
                <div className="space-y-2">
                  <div className="text-xs text-gray-600">image 分组</div>
                  {Object.keys(sec.image).map((label:string)=> (
                    <div key={label} className="grid grid-cols-[1fr_100px] items-center gap-2">
                      <Input defaultValue={label} onBlur={e=>{ const nl=e.target.value.trim(); if(!nl||nl===label) return; const v=sec.image[label]; const next=clone(sec.image); delete next[label]; next[nl]=v; set([secKey,"image"], next); }} />
                      <Button size="sm" variant="outline" onClick={()=>{ const next=clone(sec.image); delete next[label]; set([secKey,"image"], next); }}>删除</Button>
                    </div>
                  ))}
                  <Button size="sm" onClick={()=>{ const next=clone(sec.image||{}); let i=1; let name="图片组"; while(next[name]) name=`图片组${i++}`; next[name]=[]; set([secKey,"image"], next); }}>+ 添加图片组</Button>
                </div>
              )}
              {Array.isArray(sec.tables) && (
                <div className="space-y-2">
                  <div className="text-xs text-gray-600">tables</div>
                  {sec.tables.map((tb:any, ti:number)=> (
                    <div key={ti} className="space-y-2 border rounded p-2">
                      <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                        <div className="text-xs text-gray-600">name</div>
                        <Input value={tb.name||""} onChange={e=>{ const next=clone(sec.tables); next[ti].name=e.target.value; set([secKey,"tables"], next); }} />
                      </div>
                      <div className="space-y-2">
                        <div className="text-xs text-gray-600">columns</div>
                        {(tb.columns||[]).map((col:string, ci:number)=> (
                          <div key={ci} className="grid grid-cols-[1fr_100px] items-center gap-2">
                            <Input defaultValue={col} onBlur={e=>{ const nv=e.target.value.trim(); if(!nv||nv===col) return; const next=clone(sec.tables); next[ti].columns[ci]=nv; set([secKey,"tables"], next); }} />
                            <Button size="sm" variant="outline" onClick={()=>{ const next=clone(sec.tables); next[ti].columns.splice(ci,1); set([secKey,"tables"], next); }}>删除</Button>
                          </div>
                        ))}
                        <Button size="sm" onClick={()=>{ const next=clone(sec.tables); next[ti].columns=[...(next[ti].columns||[]), "新列"]; set([secKey,"tables"], next); }}>+ 添加列</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(sec.reports) && sec.reports.length>0 && (
                <div className="space-y-2">
                  <div className="text-xs text-gray-600">reports 原型</div>
                  {(()=>{ const rp = sec.reports[0]||{}; return (
                    <div className="border rounded p-2 space-y-2">
                      {rp.text && (
                        <div className="space-y-2">
                          <div className="text-xs text-gray-600">text</div>
                          {Object.keys(rp.text).map((k)=> (
                            <div key={k} className="grid grid-cols-[1fr_100px] items-center gap-2">
                              <Input defaultValue={k} onBlur={e=>{ const nk=e.target.value.trim(); if(!nk||nk===k) return; const v=rp.text[k]; const next=clone(rp.text); delete next[k]; next[nk]=v; const s=clone(sec); s.reports[0].text=next; set([secKey], s); }} />
                              <Button size="sm" variant="outline" onClick={()=>{ const next=clone(rp.text); delete next[k]; const s=clone(sec); s.reports[0].text=next; set([secKey], s); }}>删除</Button>
                            </div>
                          ))}
                          <Button size="sm" onClick={()=>{ const s=clone(sec); if(!s.reports) s.reports=[{text:{},image:{}}]; const obj=s.reports[0].text||{}; let name="新字段"; let i=1; while(obj[name]) name=`新字段${i++}`; obj[name]=""; s.reports[0].text=obj; set([secKey], s); }}>+ 添加字段</Button>
                        </div>
                      )}
                      {rp.image && (
                        <div className="space-y-2">
                          <div className="text-xs text-gray-600">image 分组</div>
                          {Object.keys(rp.image).map((label)=> (
                            <div key={label} className="grid grid-cols-[1fr_100px] items-center gap-2">
                              <Input defaultValue={label} onBlur={e=>{ const nl=e.target.value.trim(); if(!nl||nl===label) return; const v=rp.image[label]; const next=clone(rp.image); delete next[label]; next[nl]=v; const s=clone(sec); s.reports[0].image=next; set([secKey], s); }} />
                              <Button size="sm" variant="outline" onClick={()=>{ const next=clone(rp.image); delete next[label]; const s=clone(sec); s.reports[0].image=next; set([secKey], s); }}>删除</Button>
                            </div>
                          ))}
                          <Button size="sm" onClick={()=>{ const s=clone(sec); if(!s.reports) s.reports=[{text:{},image:{}}]; const obj=s.reports[0].image||{}; let name="图片组"; let i=1; while(obj[name]) name=`图片组${i++}`; obj[name]=[]; s.reports[0].image=obj; set([secKey], s); }}>+ 添加图片组</Button>
                        </div>
                      )}
                    </div>
                  ); })()}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
