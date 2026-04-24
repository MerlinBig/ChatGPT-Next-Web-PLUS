"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Loader2,
  Play,
  Upload,
  RefreshCw,
  Download,
  Users,
  AlertTriangle,
  Clock,
  TrendingUp,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  Search,
  Terminal,
  ChevronRight,
  Settings2,
  ChevronLeft,
  X,
  Plus,
} from "lucide-react";

type Job = {
  job_id: string;
  status?: string;
  current_script?: string;
  error?: string;
  created_at?: string;
  ended_at?: string;
  log?: string[];
  config?: Record<string, unknown>;
};

type DeptDoc = Record<string, unknown> & {
  部门?: string;
  人员数?: number;
  迟到次数合计?: number;
  人均迟到数?: number;
  早退次数合计?: number;
  人均早退数?: number;
  工作日加班次数?: number;
  非工作日加班次数?: number;
  累计加班时长?: number;
  人均加班时长?: number;
};

type UserDoc = Record<string, unknown> & {
  名称?: string;
  部门?: string;
  迟到总数?: number;
  早退总数?: number;
  加班总数?: number;
  工作日加班总数?: number;
  非工作日加班总数?: number;
  加班总时长?: number;
  考勤异常总数?: number;
};

type MonthItem = { month: number; year: number | null; count: number };

type ConfigForm = {
  year: number;
  month: number;
  month_start: number;
  month_end: number;
  legal_holidays: string[];
  ignore_days: string[];
  extra_workdays: string[];
  name_aliases: Record<string, string>;
  late_start: string;
  workday_end: string;
  early_severe_cut: string;
  overtime_start: string;
  processed_excel: string;
  export_excel: string;
  mongo_enabled: boolean;
  mongo_uri: string;
  mongo_db: string;
  col_kaoqin: string;
  col_total: string;
  col_user: string;
};

// 2026 年中国法定节假日（基于国务院办公厅公布安排；如有调整请以官方为准）
const CHINA_HOLIDAYS_2026: Record<
  number,
  { legal_holidays: string[]; extra_workdays: string[] }
> = {
  1: {
    legal_holidays: ["2026-01-01", "2026-01-02", "2026-01-03"],
    extra_workdays: [],
  },
  2: {
    legal_holidays: [
      "2026-02-16",
      "2026-02-17",
      "2026-02-18",
      "2026-02-19",
      "2026-02-20",
      "2026-02-21",
      "2026-02-22",
    ],
    extra_workdays: ["2026-02-14", "2026-02-28"],
  },
  3: { legal_holidays: [], extra_workdays: [] },
  4: {
    legal_holidays: ["2026-04-04", "2026-04-05", "2026-04-06"],
    extra_workdays: ["2026-04-26"],
  },
  5: {
    legal_holidays: [
      "2026-05-01",
      "2026-05-02",
      "2026-05-03",
      "2026-05-04",
      "2026-05-05",
    ],
    extra_workdays: ["2026-05-09"],
  },
  6: {
    legal_holidays: ["2026-06-19", "2026-06-20", "2026-06-21"],
    extra_workdays: [],
  },
  7: { legal_holidays: [], extra_workdays: [] },
  8: { legal_holidays: [], extra_workdays: [] },
  9: {
    legal_holidays: ["2026-09-25", "2026-09-26", "2026-09-27"],
    extra_workdays: [],
  },
  10: {
    legal_holidays: [
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
      "2026-10-08",
    ],
    extra_workdays: ["2026-10-10"],
  },
  11: { legal_holidays: [], extra_workdays: [] },
  12: { legal_holidays: [], extra_workdays: [] },
};

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function applyMonthDefaults(base: ConfigForm, year: number, month: number): ConfigForm {
  const m = Math.min(12, Math.max(1, month));
  const preset = year === 2026 ? CHINA_HOLIDAYS_2026[m] : undefined;
  return {
    ...base,
    year,
    month: m,
    month_start: 1,
    month_end: daysInMonth(year, m),
    legal_holidays: preset ? [...preset.legal_holidays] : [],
    extra_workdays: preset ? [...preset.extra_workdays] : [],
  };
}

const DEFAULT_FORM: ConfigForm = applyMonthDefaults(
  {
    year: 2026,
    month: 3,
    month_start: 1,
    month_end: 31,
    legal_holidays: [],
    ignore_days: [],
    extra_workdays: [],
    name_aliases: { 王赢超: "王嬴超" },
    late_start: "08:20",
    workday_end: "18:00",
    early_severe_cut: "17:30",
    overtime_start: "18:30",
    processed_excel: "processed_304_{year}_{month}.xlsx",
    export_excel: "kaoqin_all_{year}_{month}.xlsx",
    mongo_enabled: true,
    mongo_uri:
      "mongodb://serverMcp:123456@host.docker.internal:27022/serverMcp?authSource=admin",
    mongo_db: "serverMcp",
    col_kaoqin: "kaoqin_{year}_{month}",
    col_total: "kaoqin_total_{year}_{month}",
    col_user: "kaoqin_user_{year}_{month}",
  },
  2026,
  3,
);

function formToConfig(f: ConfigForm) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const render = (s: string) =>
    s
      .replaceAll("{year}", String(f.year))
      .replaceAll("{month}", pad(f.month))
      .replaceAll("{m}", pad(f.month));
  return {
    year: f.year,
    month: f.month,
    month_start: f.month_start,
    month_end: f.month_end,
    legal_holidays: f.legal_holidays,
    ignore_days: f.ignore_days,
    extra_workdays: f.extra_workdays,
    name_aliases: f.name_aliases,
    time_rules: [
      {
        from: `${f.year}-${pad(f.month)}-${pad(f.month_start)}`,
        to: `${f.year}-${pad(f.month)}-${pad(f.month_end)}`,
        late_start: f.late_start,
        workday_end: f.workday_end,
        early_severe_cut: f.early_severe_cut,
        overtime_start: f.overtime_start,
      },
    ],
    special_rules: [],
    output: {
      processed_excel: render(f.processed_excel),
      export_excel: render(f.export_excel),
    },
    mongo: {
      enabled: f.mongo_enabled,
      uri: f.mongo_uri,
      db: f.mongo_db,
      col_kaoqin: render(f.col_kaoqin),
      col_kaoqin_tmpl: f.col_kaoqin,
      col_total: render(f.col_total),
      col_user: render(f.col_user),
    },
  };
}

const PAGE_SIZE = 15;

export default function KaoqinPage() {
  const [tab, setTab] = useState("overview");
  const [months, setMonths] = useState<MonthItem[]>([]);
  const [selYear, setSelYear] = useState<string>("");
  const [selMonth, setSelMonth] = useState<string>("");

  const currentMonth = useMemo(
    () => (selMonth ? Number(selMonth) : 0),
    [selMonth],
  );
  const currentYear = useMemo(() => (selYear ? Number(selYear) : 0), [selYear]);

  const yearList = useMemo(() => {
    const set = new Set<number>();
    for (const m of months) if (m.year != null) set.add(m.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [months]);

  const monthListOfYear = useMemo(() => {
    const y = Number(selYear);
    return months.filter((m) => m.year === y).sort((a, b) => b.month - a.month);
  }, [months, selYear]);

  const [runOpen, setRunOpen] = useState(false);
  const [form, setForm] = useState<ConfigForm>(DEFAULT_FORM);
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [specialFile, setSpecialFile] = useState<File | null>(null);
  const [rawJsonMode, setRawJsonMode] = useState(false);
  const [rawJsonText, setRawJsonText] = useState("");
  const [creating, setCreating] = useState(false);
  const [currentJob, setCurrentJob] = useState<Job | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const [deptDocs, setDeptDocs] = useState<DeptDoc[]>([]);
  const [userDocs, setUserDocs] = useState<UserDoc[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userDept, setUserDept] = useState<string>("__all__");
  const [userSortKey, setUserSortKey] = useState<keyof UserDoc>("考勤异常总数");
  const [userSortDir, setUserSortDir] = useState<"asc" | "desc">("desc");
  const [userPage, setUserPage] = useState(1);

  const loadMonths = useCallback(async () => {
    try {
      const r = await fetch(`/api/kaoqin/stats/months`).then((r) => r.json());
      const list = (r.months || []) as MonthItem[];
      setMonths(list);
      if (list.length === 0) return;
      setSelYear((prev) => {
        if (prev && list.some((m) => String(m.year) === prev)) return prev;
        const firstWithYear = list.find((m) => m.year != null);
        return firstWithYear ? String(firstWithYear.year) : "";
      });
    } catch (e) {
      // noop
    }
  }, []);

  // keep month valid for current year
  useEffect(() => {
    if (!selYear) {
      setSelMonth("");
      return;
    }
    const list = months.filter((m) => String(m.year) === selYear);
    if (list.length === 0) {
      setSelMonth("");
      return;
    }
    setSelMonth((prev) => {
      if (prev && list.some((m) => String(m.month) === prev)) return prev;
      return String(list[0].month);
    });
  }, [selYear, months]);

  const loadStats = useCallback(async () => {
    if (!currentMonth || !currentYear) return;
    setLoadingStats(true);
    try {
      const qs = `year=${currentYear}&month=${currentMonth}`;
      const [d, u] = await Promise.all([
        fetch(`/api/kaoqin/stats/dept?${qs}`).then((r) => r.json()),
        fetch(`/api/kaoqin/stats/user?${qs}`).then((r) => r.json()),
      ]);
      setDeptDocs((d.docs || []) as DeptDoc[]);
      setUserDocs((u.docs || []) as UserDoc[]);
    } finally {
      setLoadingStats(false);
    }
  }, [currentMonth, currentYear]);

  useEffect(() => {
    loadMonths();
  }, [loadMonths]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const pollJob = useCallback(
    (id: string) => {
      if (pollRef.current) clearInterval(pollRef.current);
      const tick = async () => {
        const r = await fetch(`/api/kaoqin/jobs/${id}`);
        const j: Job = await r.json();
        setCurrentJob(j);
        if (j.status === "succeeded" || j.status === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          if (j.status === "succeeded") {
            await loadMonths();
            await loadStats();
          }
        }
      };
      tick();
      pollRef.current = setInterval(tick, 1500);
    },
    [loadMonths, loadStats],
  );

  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const onCreateAndRun = async () => {
    if (!personFile) return alert("请上传 人员部门 表");
    if (rawFiles.length === 0) return alert("请上传至少一个原始考勤表");
    let cfg: unknown;
    if (rawJsonMode) {
      try {
        cfg = JSON.parse(rawJsonText);
      } catch (e) {
        return alert("JSON 解析失败：" + (e as Error).message);
      }
    } else {
      cfg = formToConfig(form);
    }
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append("config", JSON.stringify(cfg));
      rawFiles.forEach((f) => fd.append("raw_excels", f));
      fd.append("person_excel", personFile);
      if (specialFile) fd.append("special_people_excel", specialFile);
      const r = await fetch("/api/kaoqin/jobs", { method: "POST", body: fd });
      const text = await r.text();
      let j: { job_id?: string; error?: string; message?: string } = {};
      try {
        j = text ? JSON.parse(text) : {};
      } catch {
        return alert(
          `创建任务失败：服务端返回非 JSON（${r.status}）\n${text.slice(0, 300) || "(空响应)"}\n\n请检查 Python worker 服务是否已启动（默认 http://localhost:8811）`,
        );
      }
      if (!r.ok) {
        return alert(
          `创建任务失败（${r.status}）：${j.message || j.error || JSON.stringify(j)}`,
        );
      }
      const jobId = j.job_id as string;
      await fetch(`/api/kaoqin/jobs/${jobId}/run`, { method: "POST" });
      pollJob(jobId);
    } finally {
      setCreating(false);
    }
  };

  // KPI
  const kpi = useMemo(() => {
    const totalPeople = deptDocs.reduce(
      (s, d) => s + num(d["人员数"] ?? d["部门人数"]),
      0,
    );
    const totalLate = deptDocs.reduce((s, d) => s + num(d["迟到次数合计"]), 0);
    const totalEarly = deptDocs.reduce((s, d) => s + num(d["早退次数合计"]), 0);
    const totalOtHours = deptDocs.reduce(
      (s, d) => s + num(d["累计加班时长"]),
      0,
    );
    const totalOtCount = deptDocs.reduce(
      (s, d) => s + num(d["工作日加班次数"]) + num(d["非工作日加班次数"]),
      0,
    );
    const abnormalUsers = userDocs.filter(
      (u) => num(u["考勤异常总数"]) > 0,
    ).length;
    return {
      totalPeople,
      totalLate,
      totalEarly,
      totalOtHours,
      totalOtCount,
      deptCount: deptDocs.length,
      abnormalUsers,
      userCount: userDocs.length,
    };
  }, [deptDocs, userDocs]);

  const deptList = useMemo(
    () =>
      Array.from(
        new Set(deptDocs.map((d) => String(d["部门"] ?? "")).filter(Boolean)),
      ),
    [deptDocs],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    let arr = userDocs;
    if (userDept && userDept !== "__all__")
      arr = arr.filter((u) => String(u["部门"] ?? "") === userDept);
    if (q)
      arr = arr.filter(
        (u) =>
          String(u["名称"] ?? "")
            .toLowerCase()
            .includes(q) ||
          String(u["部门"] ?? "")
            .toLowerCase()
            .includes(q),
      );
    const numericKey = userSortKey !== "名称" && userSortKey !== "部门";
    return [...arr].sort((a, b) => {
      const va = a[userSortKey];
      const vb = b[userSortKey];
      if (numericKey) {
        return userSortDir === "asc"
          ? num(va) - num(vb)
          : num(vb) - num(va);
      }
      const sa = String(va ?? "");
      const sb = String(vb ?? "");
      return userSortDir === "asc"
        ? sa.localeCompare(sb, "zh")
        : sb.localeCompare(sa, "zh");
    });
  }, [userDocs, userSearch, userDept, userSortKey, userSortDir]);

  useEffect(() => {
    setUserPage(1);
  }, [userSearch, userDept, userSortKey, userSortDir, currentMonth]);

  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice(
    (userPage - 1) * PAGE_SIZE,
    userPage * PAGE_SIZE,
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-gradient-to-br from-slate-50 via-indigo-50/30 to-violet-50/40 overflow-hidden">
      <div className="w-full mx-auto px-5 py-3 flex-1 flex flex-col min-h-0">
        {/* Header */}
        <div className="flex items-center justify-between mb-2 gap-4">
          <div className="flex items-center gap-5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight shrink-0">
              考勤统计分析
            </h1>
            <div className="inline-flex items-center gap-1 rounded-xl bg-white/70 backdrop-blur p-1 shadow-sm ring-1 ring-slate-200/60">
              {(
                [
                  { v: "overview", label: "数据总览" },
                  { v: "dept", label: "部门分析" },
                  { v: "user", label: "人员明细" },
                ] as const
              ).map((t) => {
                const active = tab === t.v;
                return (
                  <button
                    key={t.v}
                    onClick={() => setTab(t.v)}
                    className={`px-4 h-8 rounded-lg text-xs font-medium transition-all ${
                      active
                        ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl bg-white/70 backdrop-blur shadow-sm ring-1 ring-slate-200/60 overflow-hidden">
              <Select
                value={selYear}
                onValueChange={setSelYear}
                disabled={yearList.length === 0}
              >
                <SelectTrigger className="w-[96px] h-9 border-0 bg-transparent shadow-none rounded-none focus:ring-0 text-xs font-medium">
                  <SelectValue
                    placeholder={yearList.length === 0 ? "无数据" : "年份"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {yearList.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y} 年
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="w-px h-5 bg-slate-200" />
              <Select
                value={selMonth}
                onValueChange={setSelMonth}
                disabled={monthListOfYear.length === 0}
              >
                <SelectTrigger className="w-[96px] h-9 border-0 bg-transparent shadow-none rounded-none focus:ring-0 text-xs font-medium">
                  <SelectValue
                    placeholder={monthListOfYear.length === 0 ? "无数据" : "月份"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {monthListOfYear.map((m) => (
                    <SelectItem key={m.month} value={String(m.month)}>
                      {m.month} 月
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                loadMonths();
                loadStats();
              }}
              disabled={loadingStats}
              className="h-9 w-9 p-0 rounded-xl bg-white/70 backdrop-blur shadow-sm ring-1 ring-slate-200/60 hover:bg-white"
            >
              {loadingStats ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
              ) : (
                <RefreshCw className="w-4 h-4 text-slate-600" />
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!currentYear || !currentMonth || exportingXlsx}
              onClick={async () => {
                if (!currentYear || !currentMonth) return;
                setExportingXlsx(true);
                try {
                  const r = await fetch(
                    `/api/kaoqin/export?year=${currentYear}&month=${currentMonth}`,
                  );
                  if (!r.ok) {
                    const msg = await r.text();
                    alert(`导出失败（${r.status}）：${msg}`);
                    return;
                  }
                  const blob = await r.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `kaoqin_all_${currentYear}_${String(currentMonth).padStart(2, "0")}.xlsx`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                } catch (e) {
                  alert(`导出失败：${(e as Error).message}`);
                } finally {
                  setExportingXlsx(false);
                }
              }}
              className="h-9 gap-1 rounded-xl bg-white/70 backdrop-blur shadow-sm ring-1 ring-slate-200/60 hover:bg-white"
            >
              {exportingXlsx ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              下载数据
            </Button>
            <Dialog open={runOpen} onOpenChange={setRunOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  className="h-9 gap-1 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-md hover:shadow-lg transition-all text-white border-0"
                >
                  <Play className="w-4 h-4" /> 运行新任务
                </Button>
              </DialogTrigger>
              <RunDialogContent
                form={form}
                setForm={setForm}
                rawFiles={rawFiles}
                setRawFiles={setRawFiles}
                personFile={personFile}
                setPersonFile={setPersonFile}
                specialFile={specialFile}
                setSpecialFile={setSpecialFile}
                rawJsonMode={rawJsonMode}
                setRawJsonMode={setRawJsonMode}
                rawJsonText={rawJsonText}
                setRawJsonText={setRawJsonText}
                creating={creating}
                currentJob={currentJob}
                onSubmit={onCreateAndRun}
              />
            </Dialog>
          </div>
        </div>

        <Tabs
          value={tab}
          onValueChange={setTab}
          className="flex-1 flex flex-col min-h-0"
        >
          <TabsContent
            value="overview"
            className="flex-1 min-h-0 mt-0 overflow-hidden"
          >
            {deptDocs.length === 0 ? (
              <EmptyState onGoRun={() => setRunOpen(true)} />
            ) : (
              <div className="h-full flex flex-col gap-2 min-h-0">
                {/* KPI row - 4 equal columns */}
                <div className="grid grid-cols-4 gap-2 shrink-0">
                  <KpiCard
                    title="统计人数"
                    value={kpi.totalPeople || kpi.userCount}
                    hint={`${kpi.deptCount} 个部门 · ${kpi.userCount} 人`}
                    icon={<Users className="w-4 h-4" />}
                    accent="indigo"
                  />
                  <KpiCard
                    title="加班总时长"
                    value={kpi.totalOtHours.toFixed(1)}
                    hint={`${kpi.totalOtCount} 次加班`}
                    suffix="h"
                    icon={<Clock className="w-4 h-4" />}
                    accent="violet"
                  />
                  <KpiCard
                    title="迟到 / 早退"
                    value={`${kpi.totalLate} / ${kpi.totalEarly}`}
                    hint="次数合计"
                    icon={<AlertTriangle className="w-4 h-4" />}
                    accent="red"
                  />
                  <KpiCard
                    title="考勤异常人员"
                    value={kpi.abnormalUsers}
                    hint={`占 ${((kpi.abnormalUsers / Math.max(1, kpi.userCount)) * 100).toFixed(0)}% · 共 ${kpi.userCount} 人`}
                    icon={<TrendingUp className="w-4 h-4" />}
                    accent="red"
                  />
                </div>

                {/* Dashboard: row 1 = big card full-width; row 2 = 4 small cards */}
                <div className="grid grid-cols-4 grid-rows-2 gap-2 flex-1 min-h-0">
                  <OverviewCard
                    className="col-span-4"
                    title="部门排行"
                    desc="按指标切换查看各部门表现"
                  >
                    <DeptRankList deptDocs={deptDocs} />
                  </OverviewCard>

                  <OverviewCard
                    className="col-span-2"
                    title="部门人均指标"
                    desc="各部门人均表现"
                  >
                    <ToggleVBarChart
                      options={[
                        {
                          key: "ot",
                          label: "人均加班时长",
                          suffix: "h",
                          decimals: 1,
                          gradientFrom: "from-violet-400",
                          gradientTo: "to-violet-600",
                          data: deptDocs.map((d) => ({
                            name: String(d["部门"] ?? "-"),
                            value: num(d["人均加班时长"]),
                          })),
                        },
                        {
                          key: "late",
                          label: "人均迟到",
                          decimals: 1,
                          gradientFrom: "from-rose-400",
                          gradientTo: "to-rose-600",
                          data: deptDocs.map((d) => ({
                            name: String(d["部门"] ?? "-"),
                            value: num(d["人均迟到数"]),
                          })),
                        },
                      ]}
                      limit={12}
                    />
                  </OverviewCard>

                  <OverviewCard
                    className="col-span-2"
                    title="人员 Top 榜"
                    desc="个人累计排行"
                  >
                    <ToggleVBarChart
                      options={[
                        {
                          key: "ot",
                          label: "加班时长",
                          suffix: "h",
                          decimals: 1,
                          gradientFrom: "from-violet-400",
                          gradientTo: "to-violet-600",
                          data: [...userDocs]
                            .sort(
                              (a, b) =>
                                num(b["加班总时长"]) - num(a["加班总时长"]),
                            )
                            .slice(0, 10)
                            .map((d) => ({
                              name: String(d["名称"] ?? "-"),
                              value: num(d["加班总时长"]),
                            })),
                        },
                        {
                          key: "abnormal",
                          label: "考勤异常",
                          decimals: 0,
                          gradientFrom: "from-rose-400",
                          gradientTo: "to-rose-600",
                          data: [...userDocs]
                            .sort(
                              (a, b) =>
                                num(b["考勤异常总数"]) -
                                num(a["考勤异常总数"]),
                            )
                            .slice(0, 10)
                            .map((d) => ({
                              name: String(d["名称"] ?? "-"),
                              value: num(d["考勤异常总数"]),
                            })),
                        },
                      ]}
                      noTrim
                    />
                  </OverviewCard>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent
            value="dept"
            className="flex-1 min-h-0 mt-0 overflow-hidden"
          >
            <Card className="h-full flex flex-col ring-0 shadow-sm">
              <CardContent className="flex-1 min-h-0 p-3">
                <DeptTable docs={deptDocs} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent
            value="user"
            className="flex-1 min-h-0 mt-0 overflow-hidden"
          >
            <Card className="h-full flex flex-col ring-0 shadow-sm">
              <CardContent className="flex-1 min-h-0 flex flex-col p-3 gap-2">
                <div className="flex-1 min-h-0">
                  <UserTable
                    docs={pagedUsers}
                    sortKey={userSortKey}
                    sortDir={userSortDir}
                    onSort={(k) => {
                      if (k === userSortKey) {
                        setUserSortDir(userSortDir === "asc" ? "desc" : "asc");
                      } else {
                        setUserSortKey(k);
                        setUserSortDir(k === "名称" || k === "部门" ? "asc" : "desc");
                      }
                    }}
                    onQuickSort={(k, dir) => {
                      setUserSortKey(k);
                      setUserSortDir(dir);
                    }}
                    rightSlot={
                      <div className="flex items-center gap-2 ml-auto">
                        <div className="relative">
                          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <Input
                            placeholder="搜索姓名或部门"
                            className="pl-8 h-7 w-[180px] text-xs"
                            value={userSearch}
                            onChange={(e) => setUserSearch(e.target.value)}
                          />
                        </div>
                        <Select value={userDept} onValueChange={setUserDept}>
                          <SelectTrigger className="h-7 w-[160px] text-xs">
                            <SelectValue placeholder="全部部门" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__all__">全部部门</SelectItem>
                            {deptList.map((d) => (
                              <SelectItem key={d} value={d}>
                                {d}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    }
                  />
                </div>
                <Pagination
                  page={userPage}
                  pageCount={pageCount}
                  onChange={setUserPage}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

/* ====================== Run Dialog ====================== */

function RunDialogContent(props: {
  form: ConfigForm;
  setForm: (f: ConfigForm) => void;
  rawFiles: File[];
  setRawFiles: (fs: File[]) => void;
  personFile: File | null;
  setPersonFile: (f: File | null) => void;
  specialFile: File | null;
  setSpecialFile: (f: File | null) => void;
  rawJsonMode: boolean;
  setRawJsonMode: (b: boolean) => void;
  rawJsonText: string;
  setRawJsonText: (s: string) => void;
  creating: boolean;
  currentJob: Job | null;
  onSubmit: () => void;
}) {
  const {
    form,
    setForm,
    rawFiles,
    setRawFiles,
    personFile,
    setPersonFile,
    specialFile,
    setSpecialFile,
    rawJsonMode,
    setRawJsonMode,
    rawJsonText,
    setRawJsonText,
    creating,
    currentJob,
    onSubmit,
  } = props;
  const [section, setSection] = useState<"setup" | "log">("setup");
  const isRunning =
    currentJob?.status === "running" || currentJob?.status === "pending";
  const canSubmit =
    !creating && !isRunning && rawFiles.length > 0 && !!personFile;

  return (
    <DialogContent className="!max-w-none !grid-cols-1 !grid-rows-[auto_1fr_auto] w-[80vw] h-[80vh] !gap-0 !p-0 overflow-hidden sm:max-w-none">
      <DialogHeader className="px-6 pt-5 pb-3 border-b">
        <div className="flex items-center justify-between">
          <div>
            <DialogTitle>运行考勤分析任务</DialogTitle>
            <DialogDescription>
              上传数据文件并配置参数，系统将调用 Python 管线处理
            </DialogDescription>
          </div>
          {currentJob?.status && <StatusBadge status={currentJob.status} />}
        </div>
        <div className="flex gap-1 mt-3">
          {(
            [
              { key: "setup", label: "1. 文件与参数" },
              { key: "log", label: "2. 执行日志" },
            ] as const
          ).map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSection(s.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                section === s.key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </DialogHeader>

      <div className="flex-1 min-h-0 overflow-auto px-6 py-4">
        {section === "setup" && (
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-5 space-y-3">
              <div className="text-sm font-semibold text-slate-700">
                数据文件
              </div>
              <FileDrop
                step={1}
                title="原始考勤表"
                hint="可多选 · 必填"
                accept=".xls,.xlsx"
                multiple
                files={rawFiles}
                onChange={setRawFiles}
                required
              />
              <FileDrop
                step={2}
                title="人员部门表"
                hint="必填"
                accept=".xls,.xlsx"
                files={personFile ? [personFile] : []}
                onChange={(fs) => setPersonFile(fs[0] || null)}
                required
              />
            </div>
            <div className="col-span-7">
              <ConfigFormView
                form={form}
                setForm={setForm}
                rawJsonMode={rawJsonMode}
                setRawJsonMode={setRawJsonMode}
                rawJsonText={rawJsonText}
                setRawJsonText={setRawJsonText}
              />
            </div>
          </div>
        )}

        {section === "log" && (
          <div className="space-y-2">
            {currentJob?.current_script && (
              <div className="text-xs text-slate-500">
                当前脚本：{currentJob.current_script}
              </div>
            )}
            <ScrollArea className="rounded-md border bg-slate-950 h-[420px]">
              <pre className="text-xs text-slate-100 p-3 whitespace-pre-wrap font-mono">
                {(currentJob?.log || []).join("\n") ||
                  "（暂无日志 · 创建任务后实时显示）"}
              </pre>
            </ScrollArea>
            {currentJob?.status === "succeeded" && currentJob.job_id && (
              <a
                href={`/api/kaoqin/jobs/${currentJob.job_id}/download?name=${encodeURIComponent(
                  `kaoqin_all_${
                    (currentJob.config as { year?: number })?.year || ""
                  }_${String(
                    (currentJob.config as { month?: number })?.month || "",
                  ).padStart(2, "0")}.xlsx`,
                )}`}
                className="inline-flex items-center justify-center gap-1.5 text-sm w-full h-9 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition"
              >
                <Download className="w-4 h-4" /> 下载导出结果
              </a>
            )}
          </div>
        )}
      </div>

      <DialogFooter className="!m-0 !rounded-none px-6 py-3 border-t bg-white">
        <div className="flex items-center justify-between w-full">
          <div className="text-xs text-slate-500">
            {rawFiles.length > 0 && `已选 ${rawFiles.length} 个考勤表 · `}
            {personFile ? "人员表已上传" : "尚未上传人员表"}
          </div>
          <Button
            onClick={() => {
              onSubmit();
              setSection("log");
            }}
            disabled={!canSubmit}
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin mr-1" />
            ) : (
              <Play className="w-4 h-4 mr-1" />
            )}
            {isRunning ? "运行中" : "创建并运行"}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}

function ConfigFormView({
  form,
  setForm,
  rawJsonMode,
  setRawJsonMode,
  rawJsonText,
  setRawJsonText,
}: {
  form: ConfigForm;
  setForm: (f: ConfigForm) => void;
  rawJsonMode: boolean;
  setRawJsonMode: (b: boolean) => void;
  rawJsonText: string;
  setRawJsonText: (s: string) => void;
}) {
  const upd = <K extends keyof ConfigForm>(k: K, v: ConfigForm[K]) =>
    setForm({ ...form, [k]: v });
  const applyMonth = (year: number, month: number) => {
    setForm(applyMonthDefaults(form, year, month));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium text-slate-700">配置参数</div>
        <button
          type="button"
          onClick={() => {
            if (!rawJsonMode) {
              setRawJsonText(JSON.stringify(formToConfig(form), null, 2));
            }
            setRawJsonMode(!rawJsonMode);
          }}
          className="text-xs text-blue-600 hover:underline"
        >
          {rawJsonMode ? "← 返回表单" : "切换到 JSON 编辑 →"}
        </button>
      </div>

      {rawJsonMode ? (
        <Textarea
          value={rawJsonText}
          onChange={(e) => setRawJsonText(e.target.value)}
          className="font-mono text-xs h-[420px]"
        />
      ) : (
        <>
          <FormSection
            title="时间范围"
            right={
              <span className="text-[11px] text-slate-400">
                修改年/月后，起止日与节假日将自动填充
              </span>
            }
          >
            <div className="grid grid-cols-4 gap-3">
              <Field label="年份">
                <Input
                  type="number"
                  value={form.year}
                  onChange={(e) =>
                    applyMonth(Number(e.target.value) || 0, form.month)
                  }
                  className="h-8"
                />
              </Field>
              <Field label="月份">
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={form.month}
                  onChange={(e) =>
                    applyMonth(form.year, Number(e.target.value) || 1)
                  }
                  className="h-8"
                />
              </Field>
              <Field label="起始日">
                <Input
                  type="number"
                  min={1}
                  max={31}
                  value={form.month_start}
                  onChange={(e) =>
                    upd("month_start", Number(e.target.value) || 1)
                  }
                  className="h-8"
                />
              </Field>
              <Field label="截止日">
                <Input
                  type="number"
                  min={1}
                  max={31}
                  value={form.month_end}
                  onChange={(e) =>
                    upd("month_end", Number(e.target.value) || 31)
                  }
                  className="h-8"
                />
              </Field>
            </div>
          </FormSection>

          <FormSection
            title="考勤时间"
            right={
              <span className="text-[11px] text-slate-400">
                迟到 / 下班 / 严重早退 / 加班起点
              </span>
            }
          >
            <div className="grid grid-cols-4 gap-3">
              <Field label="迟到起点">
                <Input
                  type="time"
                  value={form.late_start}
                  onChange={(e) => upd("late_start", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
              <Field label="下班时间">
                <Input
                  type="time"
                  value={form.workday_end}
                  onChange={(e) => upd("workday_end", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
              <Field label="严重早退">
                <Input
                  type="time"
                  value={form.early_severe_cut}
                  onChange={(e) => upd("early_severe_cut", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
              <Field label="加班起点">
                <Input
                  type="time"
                  value={form.overtime_start}
                  onChange={(e) => upd("overtime_start", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
            </div>
          </FormSection>

          <FormSection title="日期规则">
            <div className="grid grid-cols-1 gap-3">
              <DayPicker
                label="法定节假日"
                hint="不计入工作日的日期"
                year={form.year}
                month={form.month}
                values={form.legal_holidays}
                onChange={(v) => upd("legal_holidays", v)}
                accent="red"
              />
              <DayPicker
                label="忽略日期"
                hint="不计入统计的日期"
                year={form.year}
                month={form.month}
                values={form.ignore_days}
                onChange={(v) => upd("ignore_days", v)}
                accent="slate"
              />
              <DayPicker
                label="调休工作日"
                hint="周末但要上班的日期"
                year={form.year}
                month={form.month}
                values={form.extra_workdays}
                onChange={(v) => upd("extra_workdays", v)}
                accent="indigo"
              />
            </div>
          </FormSection>

          <FormSection title="姓名别名">
            <AliasInput
              values={form.name_aliases}
              onChange={(v) => upd("name_aliases", v)}
            />
          </FormSection>

        </>
      )}
    </div>
  );
}

function FormSection({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-slate-50/50 p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold text-slate-700">{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-slate-600">{label}</Label>
      {children}
    </div>
  );
}

const DAY_ACCENTS = {
  red: "bg-red-500 text-white ring-red-500",
  indigo: "bg-indigo-500 text-white ring-indigo-500",
  slate: "bg-slate-600 text-white ring-slate-600",
} as const;

function DayPicker({
  label,
  hint,
  year,
  month,
  values,
  onChange,
  accent = "indigo",
}: {
  label: string;
  hint?: string;
  year: number;
  month: number;
  values: string[];
  onChange: (v: string[]) => void;
  accent?: keyof typeof DAY_ACCENTS;
}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Sun
  const pad = (n: number) => String(n).padStart(2, "0");
  const selected = new Set(values);
  const toggle = (d: number) => {
    const key = `${year}-${pad(month)}-${pad(d)}`;
    const next = selected.has(key)
      ? values.filter((v) => v !== key)
      : [...values, key].sort();
    onChange(next);
  };
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-slate-600">
          {label}
          <span className="ml-2 text-[11px] text-slate-400">
            {year}-{pad(month)} · 已选 {values.length} 天
          </span>
        </Label>
        {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
      </div>
      <div className="rounded-md ring-1 ring-slate-200 bg-white p-2">
        <div className="grid grid-cols-7 gap-1 text-[10px] text-slate-400 mb-1">
          {["日", "一", "二", "三", "四", "五", "六"].map((w) => (
            <div key={w} className="text-center">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d == null)
              return <div key={`e${i}`} className="h-7" />;
            const key = `${year}-${pad(month)}-${pad(d)}`;
            const isSel = selected.has(key);
            const dow = (firstDow + d - 1) % 7;
            const weekend = dow === 0 || dow === 6;
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggle(d)}
                className={`h-7 rounded text-xs font-medium transition-all ${
                  isSel
                    ? `${DAY_ACCENTS[accent]} shadow-sm`
                    : weekend
                      ? "bg-slate-50 text-slate-400 hover:bg-slate-100"
                      : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AliasInput({
  values,
  onChange,
}: {
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const entries = Object.entries(values);
  const add = () => {
    const f = from.trim();
    const t = to.trim();
    if (!f || !t) return;
    onChange({ ...values, [f]: t });
    setFrom("");
    setTo("");
  };
  const remove = (k: string) => {
    const next = { ...values };
    delete next[k];
    onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Input
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          placeholder="原始姓名"
          className="h-8 text-xs flex-1"
        />
        <span className="text-slate-400 text-xs">→</span>
        <Input
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="标准姓名"
          className="h-8 text-xs flex-1"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={add}
          className="h-8"
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </div>
      {entries.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {entries.map(([k, v]) => (
            <Badge
              key={k}
              variant="secondary"
              className="gap-1 pr-1 font-mono text-xs"
            >
              {k} → {v}
              <button
                type="button"
                onClick={() => remove(k)}
                className="hover:bg-slate-300 rounded-full"
              >
                <X className="w-3 h-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

/* ====================== Small helpers ====================== */

function num(v: unknown): number {
  if (v == null) return 0;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : 0;
}

const ACCENT_MAP = {
  indigo: {
    iconWrap: "bg-indigo-50 text-indigo-600",
    ring: "before:bg-indigo-500",
  },
  violet: {
    iconWrap: "bg-violet-50 text-violet-600",
    ring: "before:bg-violet-500",
  },
  red: {
    iconWrap: "bg-red-50 text-red-600",
    ring: "before:bg-red-500",
  },
  slate: {
    iconWrap: "bg-slate-100 text-slate-600",
    ring: "before:bg-slate-400",
  },
} as const;

function KpiCard({
  title,
  value,
  hint,
  icon,
  suffix,
  accent = "indigo",
}: {
  title: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  suffix?: string;
  accent?: keyof typeof ACCENT_MAP;
}) {
  const a = ACCENT_MAP[accent];
  return (
    <Card
      className={`relative overflow-hidden bg-white py-0 ring-0 shadow-sm hover:shadow-md transition-shadow before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-0 before:w-1 ${a.ring}`}
    >
      <CardContent className="p-2.5 pl-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 truncate">
              {title}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="text-xl font-bold text-slate-900 tracking-tight tabular-nums">
                {value}
              </span>
              {suffix && (
                <span className="text-xs text-slate-400 font-medium">
                  {suffix}
                </span>
              )}
            </div>
            {hint && (
              <div className="text-[11px] text-slate-400 mt-0.5">{hint}</div>
            )}
          </div>
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${a.iconWrap}`}
          >
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<
    string,
    { label: string; cls: string; icon: React.ReactNode }
  > = {
    succeeded: {
      label: "成功",
      cls: "bg-emerald-100 text-emerald-700 border-emerald-200",
      icon: <CheckCircle2 className="w-3 h-3" />,
    },
    failed: {
      label: "失败",
      cls: "bg-rose-100 text-rose-700 border-rose-200",
      icon: <XCircle className="w-3 h-3" />,
    },
    running: {
      label: "运行中",
      cls: "bg-blue-100 text-blue-700 border-blue-200",
      icon: <Loader2 className="w-3 h-3 animate-spin" />,
    },
    pending: {
      label: "排队中",
      cls: "bg-slate-100 text-slate-700 border-slate-200",
      icon: <Clock className="w-3 h-3" />,
    },
  };
  const v = map[status] || {
    label: status,
    cls: "bg-slate-100 text-slate-700",
    icon: null,
  };
  return (
    <Badge variant="outline" className={`gap-1 ${v.cls}`}>
      {v.icon}
      {v.label}
    </Badge>
  );
}

function EmptyState({ onGoRun }: { onGoRun: () => void }) {
  return (
    <div className="h-full flex items-center justify-center">
      <Card className="border-dashed max-w-md">
        <CardContent className="py-10 flex flex-col items-center text-center gap-3">
          <FileSpreadsheet className="w-12 h-12 text-slate-300" />
          <div>
            <div className="text-base font-medium text-slate-700">
              当前月份暂无数据
            </div>
            <div className="text-sm text-slate-500 mt-1">
              请切换月份或上传考勤表运行分析任务
            </div>
          </div>
          <Button onClick={onGoRun} className="mt-2">
            <Play className="w-4 h-4 mr-1" />
            运行新任务
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function OverviewCard({
  title,
  desc,
  children,
  className,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      size="sm"
      className={`flex flex-col min-h-0 overflow-hidden bg-white py-2 gap-2 ring-0 shadow-sm hover:shadow-md transition-shadow ${className ?? ""}`}
    >
      <CardHeader className="pb-0 px-3">
        <CardTitle className="text-xs font-semibold text-slate-800">
          {title}
        </CardTitle>
        {desc && (
          <CardDescription className="text-[11px] leading-tight">
            {desc}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex-1 min-h-0 overflow-hidden px-3 pb-2">
        {children}
      </CardContent>
    </Card>
  );
}

const SHORT_NAME = (s: string) => (s.length > 2 ? s.slice(0, 2) : s);

type MetricKey =
  | "累计加班时长"
  | "工作日加班次数"
  | "迟到次数合计"
  | "早退次数合计";
const METRICS: {
  key: MetricKey;
  label: string;
  color: string;
  fillFrom: string;
  fillTo: string;
  suffix?: string;
  decimals: number;
}[] = [
  {
    key: "累计加班时长",
    label: "加班时长",
    color: "violet",
    fillFrom: "from-violet-400",
    fillTo: "to-violet-600",
    suffix: "h",
    decimals: 1,
  },
  {
    key: "工作日加班次数",
    label: "加班次数",
    color: "indigo",
    fillFrom: "from-indigo-400",
    fillTo: "to-indigo-600",
    decimals: 0,
  },
  {
    key: "迟到次数合计",
    label: "迟到次数",
    color: "red",
    fillFrom: "from-rose-400",
    fillTo: "to-rose-600",
    decimals: 0,
  },
  {
    key: "早退次数合计",
    label: "早退次数",
    color: "amber",
    fillFrom: "from-amber-400",
    fillTo: "to-amber-600",
    decimals: 0,
  },
];

function DeptRankList({ deptDocs }: { deptDocs: DeptDoc[] }) {
  const [metricKey, setMetricKey] = useState<MetricKey>("累计加班时长");
  const metric = METRICS.find((m) => m.key === metricKey)!;
  const sorted = useMemo(
    () => [...deptDocs].sort((a, b) => num(b[metricKey]) - num(a[metricKey])),
    [deptDocs, metricKey],
  );
  const max = Math.max(1, ...sorted.map((d) => num(d[metricKey])));
  if (sorted.length === 0)
    return <div className="text-sm text-slate-500 py-6">暂无数据</div>;

  return (
    <div className="h-full flex flex-col gap-2">
      {/* 4-button toggle */}
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        {METRICS.map((m) => {
          const active = m.key === metricKey;
          return (
            <button
              key={m.key}
              onClick={() => setMetricKey(m.key)}
              className={`text-[11px] h-7 rounded-md transition-all font-medium ${
                active
                  ? `bg-gradient-to-br ${m.fillFrom} ${m.fillTo} text-white shadow-sm`
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* vertical bar chart */}
      <div className="flex-1 min-h-0 flex items-end gap-1 pt-1 pb-0.5 px-1 overflow-x-auto">
        {sorted.map((d, i) => {
          const v = num(d[metricKey]);
          const pct = (v / max) * 100;
          const name = String(d["部门"] ?? "-");
          return (
            <div
              key={i}
              className="flex-1 min-w-[32px] h-full flex flex-col items-center justify-end gap-1 group"
              title={`${name} · ${v.toFixed(metric.decimals)}${metric.suffix ?? ""}`}
            >
              <div className="text-[10px] font-mono text-slate-500 group-hover:text-slate-800 transition">
                {v.toFixed(metric.decimals)}
                {metric.suffix ?? ""}
              </div>
              <div
                className={`w-full rounded-t-md bg-gradient-to-t ${metric.fillFrom} ${metric.fillTo} shadow-sm transition-all`}
                style={{ height: `${Math.max(2, pct)}%` }}
              />
              <div className="text-[10px] text-slate-600 font-medium truncate w-full text-center">
                {SHORT_NAME(name)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type VBarOption = {
  key: string;
  label: string;
  suffix?: string;
  decimals?: number;
  gradientFrom: string;
  gradientTo: string;
  data: { name: string; value: number }[];
};

function ToggleVBarChart({
  options,
  limit = 12,
  noTrim,
}: {
  options: VBarOption[];
  limit?: number;
  noTrim?: boolean;
}) {
  const [active, setActive] = useState(options[0]?.key);
  const opt = options.find((o) => o.key === active) ?? options[0];
  if (!opt) return null;
  return (
    <div className="h-full flex flex-col gap-2">
      <div
        className="grid gap-1.5 shrink-0"
        style={{
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        }}
      >
        {options.map((o) => {
          const isActive = o.key === opt.key;
          return (
            <button
              key={o.key}
              onClick={() => setActive(o.key)}
              className={`text-[11px] h-7 rounded-md transition-all font-medium ${
                isActive
                  ? `bg-gradient-to-br ${o.gradientFrom} ${o.gradientTo} text-white shadow-sm`
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <div className="flex-1 min-h-0">
        <VBarChart
          data={opt.data}
          suffix={opt.suffix}
          decimals={opt.decimals ?? 0}
          gradientFrom={opt.gradientFrom}
          gradientTo={opt.gradientTo}
          limit={limit}
          noTrim={noTrim}
        />
      </div>
    </div>
  );
}

function VBarChart({
  data,
  suffix,
  decimals = 0,
  gradientFrom,
  gradientTo,
  limit = 12,
  noTrim,
}: {
  data: { name: string; value: number }[];
  suffix?: string;
  decimals?: number;
  gradientFrom: string;
  gradientTo: string;
  limit?: number;
  noTrim?: boolean;
}) {
  const sorted = [...data].sort((a, b) => b.value - a.value).slice(0, limit);
  const max = Math.max(1, ...sorted.map((d) => d.value));
  if (sorted.length === 0)
    return <div className="text-sm text-slate-500 py-6">暂无数据</div>;
  return (
    <div className="h-full flex items-end gap-1 pt-2 pb-0.5 px-1 overflow-x-auto">
      {sorted.map((d, i) => {
        const pct = (d.value / max) * 100;
        const label = noTrim ? d.name : SHORT_NAME(d.name);
        return (
          <div
            key={i}
            className="flex-1 min-w-[28px] h-full flex flex-col items-center justify-end gap-1 group"
            title={`${d.name} · ${d.value.toFixed(decimals)}${suffix ?? ""}`}
          >
            <div className="text-[10px] font-mono text-slate-500 group-hover:text-slate-800 transition tabular-nums">
              {d.value.toFixed(decimals)}
              {suffix ?? ""}
            </div>
            <div
              className={`w-full rounded-t-md bg-gradient-to-t ${gradientFrom} ${gradientTo} shadow-sm transition-all`}
              style={{ height: `${Math.max(2, pct)}%` }}
            />
            <div className="text-[10px] text-slate-600 font-medium truncate w-full text-center">
              {label}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FileDrop({
  step,
  title,
  hint,
  accept,
  multiple,
  files,
  onChange,
  required,
}: {
  step: number;
  title: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  files: File[];
  onChange: (fs: File[]) => void;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const hasFile = files.length > 0;
  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-semibold ${
            hasFile
              ? "bg-emerald-500 text-white"
              : "bg-slate-200 text-slate-600"
          }`}
        >
          {hasFile ? <CheckCircle2 className="w-3.5 h-3.5" /> : step}
        </span>
        <Label className="text-sm font-medium">{title}</Label>
        {required && <span className="text-xs text-rose-500">*</span>}
        {hint && <span className="text-xs text-slate-400">· {hint}</span>}
      </div>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const fs = Array.from(e.dataTransfer.files || []);
          onChange(multiple ? fs : fs.slice(0, 1));
        }}
        className={`cursor-pointer rounded-lg border-2 border-dashed px-4 py-3 transition text-sm ${
          dragOver
            ? "border-blue-400 bg-blue-50"
            : hasFile
              ? "border-emerald-200 bg-emerald-50/30"
              : "border-slate-200 bg-slate-50 hover:border-slate-300"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => onChange(Array.from(e.target.files || []))}
        />
        {hasFile ? (
          <div className="flex items-start gap-2">
            <FileSpreadsheet className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" />
            <div className="flex-1 min-w-0">
              {files.map((f, i) => (
                <div
                  key={i}
                  className="text-slate-700 truncate text-xs leading-5"
                >
                  {f.name}{" "}
                  <span className="text-slate-400">
                    ({(f.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
              ))}
            </div>
            <span className="text-xs text-blue-600 hover:underline shrink-0">
              重新选择
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-slate-500">
            <Upload className="w-4 h-4" />
            <span>点击选择或拖拽文件到此处</span>
          </div>
        )}
      </div>
    </div>
  );
}

const DEPT_COLS: { key: string; label: string; numeric: boolean }[] = [
  { key: "部门", label: "部门", numeric: false },
  { key: "人员数", label: "人员数", numeric: true },
  { key: "迟到次数合计", label: "迟到次数", numeric: true },
  { key: "人均迟到数", label: "人均迟到", numeric: true },
  { key: "早退次数合计", label: "早退次数", numeric: true },
  { key: "人均早退数", label: "人均早退", numeric: true },
  { key: "工作日加班次数", label: "工作日加班", numeric: true },
  { key: "非工作日加班次数", label: "非工作日加班", numeric: true },
  { key: "累计加班时长", label: "加班总时长", numeric: true },
  { key: "人均加班时长", label: "人均加班", numeric: true },
];

const DEPT_QUICK_SORTS: { key: string; label: string; dir: "asc" | "desc" }[] = [
  { key: "累计加班时长", label: "加班时长 ↓", dir: "desc" },
  { key: "人均加班时长", label: "人均加班 ↓", dir: "desc" },
  { key: "迟到次数合计", label: "迟到次数 ↓", dir: "desc" },
  { key: "人均迟到数", label: "人均迟到 ↓", dir: "desc" },
  { key: "早退次数合计", label: "早退次数 ↓", dir: "desc" },
  { key: "人员数", label: "人员数 ↓", dir: "desc" },
  { key: "部门", label: "部门名 ↑", dir: "asc" },
];

function DeptTable({ docs }: { docs: DeptDoc[] }) {
  const [sortKey, setSortKey] = useState<string>("累计加班时长");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [hoverCol, setHoverCol] = useState<string | null>(null);

  const sorted = useMemo(() => {
    const arr = [...docs];
    const col = DEPT_COLS.find((c) => c.key === sortKey);
    arr.sort((a, b) => {
      const va = a[sortKey as keyof DeptDoc];
      const vb = b[sortKey as keyof DeptDoc];
      if (col?.numeric) {
        return sortDir === "asc" ? num(va) - num(vb) : num(vb) - num(va);
      }
      const sa = String(va ?? "");
      const sb = String(vb ?? "");
      return sortDir === "asc"
        ? sa.localeCompare(sb, "zh")
        : sb.localeCompare(sa, "zh");
    });
    return arr;
  }, [docs, sortKey, sortDir]);

  if (docs.length === 0)
    return (
      <div className="text-sm text-slate-500 py-10 text-center">暂无数据</div>
    );

  const maxLate = Math.max(1, ...docs.map((d) => num(d["迟到次数合计"])));
  const maxOt = Math.max(1, ...docs.map((d) => num(d["累计加班时长"])));

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      const col = DEPT_COLS.find((c) => c.key === key);
      setSortKey(key);
      setSortDir(col?.numeric ? "desc" : "asc");
    }
  };

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Sort toolbar */}
      <div className="flex items-center gap-2 flex-wrap shrink-0">
        <span className="text-[11px] text-slate-500 font-medium">快捷排序</span>
        {DEPT_QUICK_SORTS.map((s) => {
          const active = sortKey === s.key && sortDir === s.dir;
          return (
            <button
              key={s.key + s.dir}
              onClick={() => {
                setSortKey(s.key);
                setSortDir(s.dir);
              }}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-all ${
                active
                  ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s.label}
            </button>
          );
        })}
        <div className="ml-auto text-[11px] text-slate-400">
          共 {sorted.length} 个部门
        </div>
      </div>

      {/* Scroll container with sticky header */}
      <div className="flex-1 min-h-0 overflow-auto rounded-lg ring-1 ring-slate-200/70 bg-white">
        <table className="w-full text-sm border-separate border-spacing-0">
          <thead>
            <tr>
              {DEPT_COLS.map((c) => {
                const isSorted = sortKey === c.key;
                const isHover = hoverCol === c.key;
                return (
                  <th
                    key={c.key}
                    onClick={() => toggleSort(c.key)}
                    onMouseEnter={() => setHoverCol(c.key)}
                    onMouseLeave={() => setHoverCol(null)}
                    className={`sticky top-0 z-10 whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold border-b border-slate-200 cursor-pointer select-none transition-colors ${
                      isSorted
                        ? "bg-indigo-50 text-indigo-700"
                        : isHover
                          ? "bg-slate-100 text-slate-700"
                          : "bg-slate-50 text-slate-600"
                    } ${c.numeric ? "text-right" : "text-left"}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {c.label}
                      {isSorted && (
                        <span className="text-[10px]">
                          {sortDir === "asc" ? "↑" : "↓"}
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((d, i) => (
              <tr
                key={i}
                className="group/row hover:bg-indigo-50/40 transition-colors"
              >
                {DEPT_COLS.map((c) => {
                  const v = d[c.key as keyof DeptDoc];
                  const isSorted = sortKey === c.key;
                  const isHover = hoverCol === c.key;
                  const colCls = `px-3 py-2 border-b border-slate-100 transition-colors ${
                    isSorted
                      ? "bg-indigo-50/50 group-hover/row:bg-indigo-100/60"
                      : isHover
                        ? "bg-slate-50"
                        : ""
                  }`;
                  if (c.key === "部门") {
                    return (
                      <td
                        key={c.key}
                        className={`${colCls} font-medium text-slate-800 whitespace-nowrap`}
                      >
                        {String(v ?? "")}
                      </td>
                    );
                  }
                  if (c.key === "迟到次数合计") {
                    return (
                      <td key={c.key} className={colCls}>
                        <InlineBar
                          value={num(v)}
                          max={maxLate}
                          color="bg-red-500"
                        />
                      </td>
                    );
                  }
                  if (c.key === "累计加班时长") {
                    return (
                      <td key={c.key} className={colCls}>
                        <InlineBar
                          value={num(v)}
                          max={maxOt}
                          color="bg-violet-500"
                          suffix="h"
                        />
                      </td>
                    );
                  }
                  return (
                    <td
                      key={c.key}
                      className={`${colCls} font-mono text-xs text-right tabular-nums text-slate-700`}
                    >
                      {fmt(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const USER_COLS: { key: keyof UserDoc; label: string; numeric: boolean }[] = [
  { key: "名称", label: "名称", numeric: false },
  { key: "部门", label: "部门", numeric: false },
  { key: "迟到总数", label: "迟到", numeric: true },
  { key: "早退总数", label: "早退", numeric: true },
  { key: "加班总数", label: "加班次数", numeric: true },
  { key: "工作日加班总数", label: "工作日加班", numeric: true },
  { key: "非工作日加班总数", label: "非工作日加班", numeric: true },
  { key: "加班总时长", label: "加班总时长", numeric: true },
  { key: "考勤异常总数", label: "异常总数", numeric: true },
];

const USER_QUICK_SORTS: {
  key: keyof UserDoc;
  label: string;
  dir: "asc" | "desc";
}[] = [
  { key: "考勤异常总数", label: "异常总数 ↓", dir: "desc" },
  { key: "加班总时长", label: "加班时长 ↓", dir: "desc" },
  { key: "加班总数", label: "加班次数 ↓", dir: "desc" },
  { key: "迟到总数", label: "迟到 ↓", dir: "desc" },
  { key: "早退总数", label: "早退 ↓", dir: "desc" },
  { key: "名称", label: "姓名 ↑", dir: "asc" },
];

function UserTable({
  docs,
  sortKey,
  sortDir,
  onSort,
  onQuickSort,
  rightSlot,
}: {
  docs: UserDoc[];
  sortKey: keyof UserDoc;
  sortDir: "asc" | "desc";
  onSort: (k: keyof UserDoc) => void;
  onQuickSort: (k: keyof UserDoc, dir: "asc" | "desc") => void;
  rightSlot?: React.ReactNode;
}) {
  const [hoverCol, setHoverCol] = useState<string | null>(null);

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Quick sort toolbar */}
      <div className="flex items-center gap-2 flex-wrap shrink-0">
        <span className="text-[11px] text-slate-500 font-medium">快捷排序</span>
        {USER_QUICK_SORTS.map((s) => {
          const active = sortKey === s.key && sortDir === s.dir;
          return (
            <button
              key={String(s.key) + s.dir}
              onClick={() => onQuickSort(s.key, s.dir)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-all ${
                active
                  ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {s.label}
            </button>
          );
        })}
        {rightSlot}
      </div>

      {docs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
          没有匹配的人员
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto rounded-lg ring-1 ring-slate-200/70 bg-white">
          <table className="w-full text-sm border-separate border-spacing-0">
            <thead>
              <tr>
                {USER_COLS.map((c) => {
                  const isSorted = sortKey === c.key;
                  const isHover = hoverCol === String(c.key);
                  return (
                    <th
                      key={String(c.key)}
                      onClick={() => onSort(c.key)}
                      onMouseEnter={() => setHoverCol(String(c.key))}
                      onMouseLeave={() => setHoverCol(null)}
                      className={`sticky top-0 z-10 whitespace-nowrap px-3 py-2 text-[11px] font-semibold border-b border-slate-200 cursor-pointer select-none transition-colors ${
                        isSorted
                          ? "bg-indigo-50 text-indigo-700"
                          : isHover
                            ? "bg-slate-100 text-slate-700"
                            : "bg-slate-50 text-slate-600"
                      } ${c.numeric ? "text-right" : "text-left"}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {c.label}
                        {isSorted && (
                          <span className="text-[10px]">
                            {sortDir === "asc" ? "↑" : "↓"}
                          </span>
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {docs.map((d, i) => {
                const abnormal = num(d["考勤异常总数"]);
                return (
                  <tr
                    key={i}
                    className="group/row hover:bg-indigo-50/40 transition-colors"
                  >
                    {USER_COLS.map((c) => {
                      const v = d[c.key];
                      const isSorted = sortKey === c.key;
                      const isHover = hoverCol === String(c.key);
                      const colCls = `px-3 py-2 border-b border-slate-100 transition-colors ${
                        isSorted
                          ? "bg-indigo-50/50 group-hover/row:bg-indigo-100/60"
                          : isHover
                            ? "bg-slate-50"
                            : ""
                      }`;
                      if (c.key === "名称") {
                        return (
                          <td
                            key={String(c.key)}
                            className={`${colCls} font-medium text-slate-800 whitespace-nowrap`}
                          >
                            {String(v ?? "")}
                          </td>
                        );
                      }
                      if (c.key === "部门") {
                        return (
                          <td
                            key={String(c.key)}
                            className={`${colCls} whitespace-nowrap`}
                          >
                            <Badge
                              variant="secondary"
                              className="font-normal text-[11px]"
                            >
                              {String(v ?? "")}
                            </Badge>
                          </td>
                        );
                      }
                      if (c.key === "考勤异常总数") {
                        return (
                          <td
                            key={String(c.key)}
                            className={`${colCls} text-right`}
                          >
                            {abnormal > 0 ? (
                              <Badge
                                variant="outline"
                                className="bg-red-50 text-red-700 border-red-200 font-mono"
                              >
                                {abnormal}
                              </Badge>
                            ) : (
                              <span className="text-slate-400 font-mono text-xs">
                                0
                              </span>
                            )}
                          </td>
                        );
                      }
                      return (
                        <td
                          key={String(c.key)}
                          className={`${colCls} font-mono text-xs text-right tabular-nums text-slate-700`}
                        >
                          {fmt(v)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  onChange: (p: number) => void;
}) {
  const pages = useMemo(() => {
    const arr: (number | "…")[] = [];
    const push = (n: number | "…") => arr.push(n);
    const total = pageCount;
    if (total <= 7) {
      for (let i = 1; i <= total; i++) push(i);
      return arr;
    }
    push(1);
    if (page > 3) push("…");
    const start = Math.max(2, page - 1);
    const end = Math.min(total - 1, page + 1);
    for (let i = start; i <= end; i++) push(i);
    if (page < total - 2) push("…");
    push(total);
    return arr;
  }, [page, pageCount]);

  return (
    <div className="flex items-center justify-end gap-1 pt-2">
      <Button
        variant="outline"
        size="sm"
        className="h-7 w-7 p-0"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft className="w-4 h-4" />
      </Button>
      {pages.map((p, i) =>
        p === "…" ? (
          <span
            key={`e-${i}`}
            className="text-xs text-slate-400 px-1 select-none"
          >
            …
          </span>
        ) : (
          <Button
            key={p}
            variant={p === page ? "default" : "outline"}
            size="sm"
            className="h-7 w-7 p-0 text-xs"
            onClick={() => onChange(p)}
          >
            {p}
          </Button>
        ),
      )}
      <Button
        variant="outline"
        size="sm"
        className="h-7 w-7 p-0"
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}

function InlineBar({
  value,
  max,
  color,
  suffix,
}: {
  value: number;
  max: number;
  color: string;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className="flex-1 h-1.5 bg-slate-100 rounded overflow-hidden">
        <div
          className={`h-full ${color} rounded`}
          style={{ width: `${(value / max) * 100}%` }}
        />
      </div>
      <span className="font-mono text-xs text-slate-600 w-12 text-right">
        {value.toFixed(value % 1 === 0 ? 0 : 1)}
        {suffix}
      </span>
    </div>
  );
}

function fmt(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v))
    return v
      .map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x)))
      .join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "number") return v.toFixed(v % 1 === 0 ? 0 : 2);
  return String(v);
}
