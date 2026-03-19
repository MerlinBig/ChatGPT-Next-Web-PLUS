"use client"

import React from 'react'

interface PdfViewerProps {
  url?: string
  className?: string
}

// Lightweight PDF viewer using native browser PDF support via <iframe>
// Avoids adding new dependencies; works with presigned MinIO URLs
export function PdfViewer({ url, className }: PdfViewerProps) {
  if (!url) {
    return (
      <div className={"flex h-full items-center justify-center text-sm text-gray-500 " + (className || '')}>
        请选择左侧简历进行预览
      </div>
    )
  }
  return (
    <iframe
      src={url}
      className={className || 'w-full h-full border rounded-md'}
      title="PDF预览"
    />
  )
}

export default PdfViewer
