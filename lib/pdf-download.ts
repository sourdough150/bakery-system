export type PreparedPdf = {
  file: File
  filename: string
  url: string
  canShare: boolean
  preferShare: boolean
}

export function preparePdfDownload(blob: Blob, filename: string): PreparedPdf {
  const file = new File([blob], filename, { type: 'application/pdf' })
  let canShare = false
  try {
    canShare = typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] })
  } catch {
    canShare = false
  }
  const preferShare = canShare
    && typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches
  return {
    file,
    filename,
    url: URL.createObjectURL(file),
    canShare,
    preferShare,
  }
}

export async function sharePdfFile(file: File) {
  await navigator.share({ files: [file], title: file.name })
}
