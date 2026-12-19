import { useEffect, useRef, useState } from 'react'

function getDuration() {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--dur-count-up')
    .trim()
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return 850
  return value.endsWith('s') && !value.endsWith('ms') ? number * 1000 : number
}

function AnimatedValue({
  value,
  formatter = (number) => Math.round(number).toLocaleString(),
  className = '',
  ariaHidden = false,
}) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [current, setCurrent] = useState(0)
  const hasAnimated = useRef(false)

  useEffect(() => {
    if (reducedMotion || hasAnimated.current) {
      setCurrent(target)
      return undefined
    }

    const duration = getDuration()
    const startTime = performance.now()
    let frameId
    hasAnimated.current = true

    function updateValue(now) {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - ((1 - progress) ** 3)
      setCurrent(target * eased)
      if (progress < 1) frameId = window.requestAnimationFrame(updateValue)
    }

    frameId = window.requestAnimationFrame(updateValue)
    return () => window.cancelAnimationFrame(frameId)
  }, [reducedMotion, target])

  return (
    <span className={className} aria-hidden={ariaHidden || undefined}>
      <span aria-hidden="true">{formatter(reducedMotion ? target : current)}</span>
      <span className="visually-hidden">{formatter(target)}</span>
    </span>
  )
}

export default AnimatedValue
