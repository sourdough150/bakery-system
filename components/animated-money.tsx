'use client'

import { useEffect, useRef, useState } from 'react'
import { money } from '@/lib/erp'

export default function AnimatedMoney({ value, ready = true }: { value: number; ready?: boolean }) {
  const [displayValue, setDisplayValue] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(false)
  const hasAnimated = useRef(false)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!ready) return
    if (hasAnimated.current || reducedMotion) {
      hasAnimated.current = true
      setDisplayValue(value)
      return
    }

    let startTime: number | null = null
    let frame = 0
    const duration = 900
    const animate = (timestamp: number) => {
      hasAnimated.current = true
      startTime ??= timestamp
      const progress = Math.min((timestamp - startTime) / duration, 1)
      setDisplayValue(Math.round(value * progress))
      if (progress < 1) frame = window.requestAnimationFrame(animate)
    }

    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [ready, reducedMotion, value])

  return <>{money(displayValue)}</>
}
