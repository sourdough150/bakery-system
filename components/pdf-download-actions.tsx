'use client'

import { useEffect, useRef } from 'react'
import { Download, Share2, X } from 'lucide-react'
import type { PreparedPdf } from '@/lib/pdf-download'

export default function PdfDownloadActions({
  preparedPdf,
  onShare,
  onDismiss,
}: {
  preparedPdf: PreparedPdf
  onShare: () => void
  onDismiss: () => void
}) {
  const downloadStarted = useRef(false)

  useEffect(() => {
    downloadStarted.current = false
    return () => {
      if (!downloadStarted.current) URL.revokeObjectURL(preparedPdf.url)
    }
  }, [preparedPdf.url])

  function keepUrlAvailableForDownload() {
    downloadStarted.current = true
    window.setTimeout(() => URL.revokeObjectURL(preparedPdf.url), 60_000)
  }

  return (
    <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
      <p className="font-semibold">{preparedPdf.filename} is ready.</p>
      <p className="mt-1 text-xs">
        {preparedPdf.preferShare
          ? 'Use Share / Save PDF, then choose Save to Files or another destination.'
          : 'If your phone opens a PDF preview, use its Share option to save the file.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!preparedPdf.preferShare && (
          <a
            href={preparedPdf.url}
            download={preparedPdf.filename}
            onClick={keepUrlAvailableForDownload}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
          >
            <Download className="size-4" /> Download PDF
          </a>
        )}
        {preparedPdf.canShare && (
          <button
            type="button"
            onClick={onShare}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${preparedPdf.preferShare ? 'bg-emerald-700 text-white' : 'border border-emerald-300'}`}
          >
            <Share2 className="size-4" /> Share / Save PDF
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss PDF actions"
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold"
        >
          <X className="size-4" /> Dismiss
        </button>
      </div>
    </div>
  )
}
