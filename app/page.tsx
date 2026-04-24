import Link from "next/link";
import {
  FileCheck,
  PenLine,
  Table2,
  MessageCircleQuestion,
  FileSpreadsheet,
  Users,
  CalendarClock,
} from "lucide-react";

const apps = [
  {
    name: "报告工作台",
    description: "AI 辅助填写报告模板，智能生成结构化内容",
    href: "/report",
    icon: FileSpreadsheet,
    color: "bg-blue-500",
  },
  {
    name: "人才库",
    description: "简历解析与人才信息管理，批量处理与检索",
    href: "/talent-master",
    icon: Users,
    color: "bg-violet-500",
  },
  {
    name: "规则审查",
    description: "基于自定义规则库，自动审查文档合规性",
    href: "/rule-checker",
    icon: FileCheck,
    color: "bg-emerald-500",
  },
  {
    name: "文章润色",
    description: "智能纠错、润色与重写，支持全文生成",
    href: "/article-polisher",
    icon: PenLine,
    color: "bg-amber-500",
  },
  {
    name: "自动化表格",
    description: "粘贴或上传任意数据，自动识别并生成可编辑表格",
    href: "/auto-table",
    icon: Table2,
    color: "bg-rose-500",
  },
  {
    name: "考勤统计",
    description: "上传原始考勤表，运行管线生成部门/人员统计并可视化",
    href: "/kaoqin",
    icon: CalendarClock,
    color: "bg-indigo-500",
  },
  {
    name: "知识问答",
    description: "上传文档构建知识库，基于检索增强的智能问答",
    href: "/knowledge-qa",
    icon: MessageCircleQuestion,
    color: "bg-cyan-500",
  },
];

export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center bg-slate-50">
      <div className="w-full max-w-5xl px-6 py-16">
        <div className="text-center mb-12">
          <h1 className="text-3xl font-bold text-slate-900 mb-3">
            智能体工作台
          </h1>
          <p className="text-slate-500 text-lg">
            选择一个应用开始工作
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {apps.map((app) => (
            <Link
              key={app.href}
              href={app.href}
              className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:shadow-md hover:border-slate-300"
            >
              <div
                className={`${app.color} w-10 h-10 rounded-lg flex items-center justify-center mb-4`}
              >
                <app.icon className="w-5 h-5 text-white" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 mb-1 group-hover:text-blue-600 transition-colors">
                {app.name}
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed">
                {app.description}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
