import type { Skill } from './types';

const skillRegistry = new Map<string, Skill>();

/** 注册一个技能 */
export function registerSkill(skill: Skill): void {
  skillRegistry.set(skill.name, skill);
}

/** 获取单个技能 */
export function getSkill(name: string): Skill | undefined {
  return skillRegistry.get(name);
}

/** 批量获取技能 */
export function getSkills(names: string[]): Record<string, Skill> {
  const result: Record<string, Skill> = {};
  for (const name of names) {
    const skill = skillRegistry.get(name);
    if (skill) result[name] = skill;
  }
  return result;
}

/** 列出所有已注册技能 */
export function listSkills(): Skill[] {
  return Array.from(skillRegistry.values());
}
