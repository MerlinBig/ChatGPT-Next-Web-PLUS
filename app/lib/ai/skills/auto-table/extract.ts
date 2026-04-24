import type { Skill } from '../types';
import { registerSkill } from '../registry';

export const tableExtractSkill: Skill = {
  name: 'auto-table-extract',
  description: '从非结构化文本中提取表格数据',
  systemPrompt: `你是数据提取助手。从给定文本中提取结构化表格数据。

规则：
1. columns 数组中每个对象包含 key（英文标识）、label（中文列名）、type（text/number/date）
2. rows 数组中每个对象的键对应 columns 中的 key
3. 尽量保留原始数据的精确值，不要编造数据
4. 如果用户指定了提取要求，严格按照要求提取
5. 数字类型的值用数字而非字符串`,
  model: 'chat-model',
  temperature: 0.1,
};

export const tableTransformSkill: Skill = {
  name: 'auto-table-transform',
  description: '根据指令转换表格数据',
  systemPrompt: `你是数据转换助手。根据用户指令修改表格结构或内容。
输入包含当前表格的 columns 和 rows，以及用户的转换指令。
返回转换后的完整 columns 和 rows。
保持 columns 的 key/label/type 结构不变。`,
  model: 'chat-model',
  temperature: 0.1,
};

registerSkill(tableExtractSkill);
registerSkill(tableTransformSkill);
