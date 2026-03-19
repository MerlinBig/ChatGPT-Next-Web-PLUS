import type { ChatCompletionTool } from "openai/resources";

// 工具数据获取函数 - 从API或静态定义获取工具数据
export async function getTools(): Promise<ChatCompletionTool[]> {
  try {
    // 在服务器端无法使用fetch，检查当前环境
    const isServer = typeof window === 'undefined';

    if (isServer) {
      // 如果是服务器端，尝试直接导入服务器端模块
      try {
        const { serverMcpClient } = await import('../mongo/serverMcpClient');
        const servers = await serverMcpClient.getAllServers();

        if (!servers || servers.length === 0) {
          console.warn('数据库中未找到工具数据，将使用默认工具配置');
          return getDefaultTools();
        }

        // 转换为OpenAI工具格式
        const formattedTools: ChatCompletionTool[] = servers.map((tool) => ({
          type: tool.type as "function" || "function",
          function: tool.function || {
            name: tool.toolName,
            description: tool.description || "",
            parameters: tool.toolSchema || {}
          }
        }));

        console.log(`成功从数据库获取${formattedTools.length}个工具`);
        return formattedTools;
      } catch (serverError) {
        console.error('从数据库获取工具数据失败:', serverError);
        return getDefaultTools();
      }
    } else {
      // 客户端环境，使用fetch从API获取
      const response = await fetch('/api/chat/midllm/tools');

      if (!response.ok) {
        console.warn(`获取工具数据失败：${response.status} ${response.statusText}，将使用默认工具配置`);
        return getDefaultTools();
      }

      const tools = await response.json();

      if (!tools || !Array.isArray(tools) || tools.length === 0) {
        console.warn('API返回的工具数据无效或为空，将使用默认工具配置');
        return getDefaultTools();
      }

      console.log(`成功从API获取${tools.length}个工具`);
      return tools;
    }
  } catch (error) {
    console.error('获取工具数据出错:', error);
    return getDefaultTools();
  }
}

// 默认静态工具定义 - 当API不可用时使用
export function getDefaultTools(): ChatCompletionTool[] {
  return [
    {
      type: "function",
      function: {
        name: "mongo/mongo-query",
        description: "执行MongoDB查询操作，获取数据库中的文档。适用于查询考勤、人事等数据库记录。",
        parameters: {
          type: "object",
          properties: {
            action: {
              type: "string",
              description: "操作类型：find, findOne, count等",
              enum: ["find", "findOne", "count", "aggregate"]
            },
            question: {
              type: "string",
              description: "问题或查询文本，用于检索数据"
            },
            collection: {
              type: "string",
              description: "要查询的MongoDB集合名，例如：attendance（考勤）, employees（员工）, leaves（请假）等"
            },
            database: {
              type: "string",
              description: "MongoDB数据库名"
            },
            filter: {
              type: "object",
              description: "MongoDB筛选条件：可以是{field, value}或filter对象，例如查找迟到记录: {\"type\":\"late\", \"month\":\"03\"}"
            },
            limit: {
              type: "integer",
              description: "返回文档最大数量"
            },
            skip: {
              type: "integer",
              description: "跳过的文档数量（分页用）"
            },
            projection: {
              type: "object",
              description: "结果中包含的字段，例如: {\"name\":1,\"date\":1,\"status\":1}"
            },
            sort: {
              type: "object",
              description: "结果排序方式，如 {\"date\": -1}表示按日期降序"
            },
            countOnly: {
              type: "boolean",
              description: "只返回匹配文档数量"
            },
            summary: {
              type: "boolean",
              description: "返回摘要而不是完整文档"
            },
            prompt: {
              type: "string",
              description: "查询补充提示或上下文"
            }
          },
          required: ["collection", "action"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "getCharacterInfo",
        description: "从 MCP 服务获取角色信息",
        parameters: {
          type: "object",
          properties: {
            characterId: { type: "string", description: "角色的唯一 ID" },
          },
          required: ["characterId"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "ragflow/get_ragflow_chunks_content",
        description: "查询知识库的文档内容块，返回指定文档的分块内容",
        parameters: {
          type: "object",
          properties: {
            dataset_id: {
              type: "string",
              description: "数据集的唯一ID"
            },
            document_id: {
              type: "string",
              description: "文档的唯一ID"
            },
            page: {
              type: "string",
              description: "要获取的页码，从1开始计数，传入字符串格式如\"1\""
            },
            page_size: {
              type: "string",
              description: "每页返回的块数量，建议值5-20，传入字符串格式如\"10\""
            }
          },
          required: ["dataset_id", "document_id"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "pdf_word_compare/compare_pdf_word",
        description: "比较PDF和Word文档中指定章节的内容，并分析差异。",
        parameters: {
          type: "object",
          properties: {
            file_path: {
              type: "string",
              description: "PDF文件的minio下载地址（URL）。"
            },
            compare_path: {
              type: "string",
              description: "Word文件的minio下载地址（URL）。"
            },
            section_title: {
              type: "string",
              description: "要比较的章节标题，例如 '人员控制措施' 或 '安全管理'。"
            }
          },
          required: ["file_path", "compare_path", "section_title"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "pdf_mongo_compare/extract_danger_table_from_pdf_merge",
        description: "提取PDF中的危险点分析及预控措施表格数据，并与MongoDB数据库中相同“工作内容”和“工作点位”的记录进行对比，输出结构化对比结论。",
        parameters: {
          type: "object",
          properties: {
            pdf_path: {
              type: "string",
              description: "PDF文件的MinIO下载地址（URL），请直接使用系统提供的第1个文件URL。"
            },
            action: {
              type: "string",
              description: "操作类型，固定为'extract_danger'"
            }
          },
          required: ["pdf_path", "action"]
        }
      }
    }
  ]
}