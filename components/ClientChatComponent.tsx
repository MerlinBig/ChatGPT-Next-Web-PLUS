"use client";

import { useState, useRef, useEffect } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export default function ClientChatComponent({
  conversationId,
}: {
  conversationId: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // 滚动到底部
  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = () => {
    if (!input.trim()) return;
    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim(),
    };
    // 简易本地回显
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    // TODO: 调用后端 API 获取 assistant 回复，这里先模拟
    const assistantMsg: Message = {
      id: (Date.now() + 1).toString(),
      role: "assistant",
      content: `收到：${userMsg.content}`,
    };
    setTimeout(() => setMessages((prev) => [...prev, assistantMsg]), 500);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* 消息列表 */}
      <div className="flex-1 overflow-auto p-4 space-y-2 bg-white/70">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-md px-3 py-2 text-sm whitespace-pre-line ${
              m.role === "user" ? "bg-blue-50 self-end" : "bg-gray-100 self-start"
            }`}
          >
            {m.content}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* 输入框 */}
      <div className="border-t p-3 flex gap-2 bg-white">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="输入消息..."
          className="flex-1 resize-none h-20"
        />
        <Button onClick={handleSend} disabled={!input.trim()}>
          发送
        </Button>
      </div>
    </div>
  );
}
