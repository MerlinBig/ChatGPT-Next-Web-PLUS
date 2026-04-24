"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Zap } from "lucide-react";

export interface SkillItem {
  name: string;
  label: string;
  description: string;
  icon?: React.ReactNode;
}

interface SkillPanelProps {
  skills: SkillItem[];
  /** 当前正在执行的技能名 */
  running?: string | null;
  /** 点击执行技能 */
  onExecute: (skillName: string) => void;
  className?: string;
}

export default function SkillPanel({
  skills,
  running,
  onExecute,
  className = "",
}: SkillPanelProps) {
  return (
    <div className={`space-y-2 ${className}`}>
      <h3 className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
        <Zap className="h-4 w-4" />
        AI 技能
      </h3>
      {skills.map((skill) => {
        const isRunning = running === skill.name;
        return (
          <Button
            key={skill.name}
            variant="outline"
            size="sm"
            className="w-full justify-start text-left h-auto py-2"
            disabled={!!running}
            onClick={() => onExecute(skill.name)}
          >
            <div className="flex items-start gap-2 w-full">
              <div className="mt-0.5">
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  skill.icon ?? <Zap className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-medium text-sm">{skill.label}</div>
                <div className="text-xs text-gray-500 line-clamp-2">
                  {skill.description}
                </div>
              </div>
            </div>
          </Button>
        );
      })}
    </div>
  );
}
