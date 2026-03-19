"use client";

import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";

export default function DocumentEditor({
  initialContent = "",
  onChange,
}: {
  initialContent?: string;
  onChange?: (content: string) => void;
}) {
  const [content, setContent] = useState(initialContent);

  const handleChange = (val: string) => {
    setContent(val);
    onChange?.(val);
  };

  return (
    <div className="h-full w-full flex flex-col">
      <Textarea
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        className="flex-1 resize-none"
        placeholder="在此编辑文档..."
      />
    </div>
  );
}
