"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, CheckSquare, Square, ShieldCheck } from "lucide-react";

interface Rule {
  _id: string;
  name: string;
  category: string;
  content: string;
  keywords: string[];
}

interface RuleLibraryProps {
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
}

export default function RuleLibrary({
  selectedIds,
  onSelectionChange,
}: RuleLibraryProps) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<Rule | null>(null);
  const [form, setForm] = useState({
    name: "",
    category: "",
    content: "",
    keywords: "",
  });

  const fetchRules = useCallback(async () => {
    const resp = await fetch("/api/rule-checker/rules");
    const data = await resp.json();
    if (data.ok) setRules(data.rules);
  }, []);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  const toggleRule = (id: string) => {
    onSelectionChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id],
    );
  };

  const selectAll = () => {
    if (selectedIds.length === rules.length) {
      onSelectionChange([]);
    } else {
      onSelectionChange(rules.map((r) => r._id));
    }
  };

  const openAdd = () => {
    setEditingRule(null);
    setForm({ name: "", category: "通用", content: "", keywords: "" });
    setDialogOpen(true);
  };

  const openEdit = (rule: Rule) => {
    setEditingRule(rule);
    setForm({
      name: rule.name,
      category: rule.category,
      content: rule.content,
      keywords: rule.keywords.join(", "),
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const body = { ...form };
    if (editingRule) {
      await fetch(`/api/rule-checker/rules/${editingRule._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } else {
      await fetch("/api/rule-checker/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    setDialogOpen(false);
    fetchRules();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/rule-checker/rules/${id}`, { method: "DELETE" });
    onSelectionChange(selectedIds.filter((x) => x !== id));
    fetchRules();
  };

  // 按 category 分组
  const grouped = rules.reduce<Record<string, Rule[]>>((acc, r) => {
    (acc[r.category] = acc[r.category] || []).push(r);
    return acc;
  }, {});

  const allSelected = rules.length > 0 && selectedIds.length === rules.length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-gray-500" />
          规则库
          {rules.length > 0 && (
            <span className="text-xs text-gray-400 font-normal">
              ({selectedIds.length}/{rules.length})
            </span>
          )}
        </h3>
        <div className="flex items-center gap-0.5">
          {rules.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={selectAll}
              title={allSelected ? "取消全选" : "全选"}
            >
              {allSelected ? (
                <CheckSquare className="h-4 w-4 text-blue-600" />
              ) : (
                <Square className="h-4 w-4" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={openAdd}
            title="添加规则"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="space-y-3 overflow-auto max-h-[50vh]">
        {Object.entries(grouped).map(([cat, catRules]) => (
          <div key={cat}>
            <div className="text-xs text-gray-500 font-medium mb-1 px-1">
              {cat}
            </div>
            {catRules.map((rule) => (
              <div
                key={rule._id}
                className="flex items-start gap-2 py-1.5 px-1 rounded hover:bg-gray-100 group"
              >
                <Checkbox
                  checked={selectedIds.includes(rule._id)}
                  onCheckedChange={() => toggleRule(rule._id)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {rule.name}
                  </div>
                  <div className="text-xs text-gray-400 line-clamp-1">
                    {rule.content.slice(0, 60)}...
                  </div>
                  {rule.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {rule.keywords.slice(0, 3).map((kw) => (
                        <span
                          key={kw}
                          className="text-[10px] px-1.5 py-0 rounded bg-blue-50 text-blue-500"
                        >
                          {kw}
                        </span>
                      ))}
                      {rule.keywords.length > 3 && (
                        <span className="text-[10px] text-gray-400">
                          +{rule.keywords.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="hidden group-hover:flex gap-0.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => openEdit(rule)}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => handleDelete(rule._id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ))}
        {rules.length === 0 && (
          <div className="text-xs text-gray-400 text-center py-4">
            暂无规则，点击 + 添加
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingRule ? "编辑规则" : "添加规则"}
            </DialogTitle>
            <DialogDescription>
              {editingRule
                ? "修改规则内容和关键词配置"
                : "创建新的审查规则"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="规则名称"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Input
                placeholder="分类"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </div>
            <Textarea
              placeholder="规则内容..."
              className="h-32 resize-none text-sm"
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
            />
            <Input
              placeholder="关键词（逗号分隔，可选）"
              className="text-sm"
              value={form.keywords}
              onChange={(e) =>
                setForm({ ...form, keywords: e.target.value })
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button size="sm" onClick={handleSave} disabled={!form.name || !form.content}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
