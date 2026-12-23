export type PreparedPdf = {
  file: File
  filename: string
  url: string
  canShare: boolean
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
  return {
    file,
    filename,
    url: URL.createObjectURL(file),
    canShare,
  }
}

export async function sharePdfFile(file: File) {
  await navigator.share({ files: [file], title: file.name })
}
