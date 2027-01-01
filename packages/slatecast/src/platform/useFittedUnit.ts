import { useLayoutEffect, useState } from "preact/hooks"

/**
 * How much larger this display is than the desk display the panels are
 * designed for. A panel uses it to claim enough room, and to choose its shape,
 * so that it is not a small strip under huge cameras on a large display.
 */
export const getDisplayScale = () =>
  Math.min(
    2,
    Math.max(
      1,
      Math.min(
        window.innerWidth / 1024,
        window.innerHeight / 600,
      ),
    ),
  )

/** An element's inner size, kept current and known before the first paint. */
export const useElementSize = () => {
  // State, not a ref object: the element can appear after the first render.
  const [target, setTarget] =
    useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!target) return
    const measure = () => {
      const next = {
        width: target.clientWidth,
        height: target.clientHeight,
      }
      setSize((previous) =>
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next,
      )
    }
    measure()
    // The next frame: a new size redraws charts, which may resize others.
    const state = { frame: 0 }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(state.frame)
      state.frame = requestAnimationFrame(measure)
    })
    observer.observe(target)
    return () => {
      cancelAnimationFrame(state.frame)
      observer.disconnect()
    }
  }, [target])
  return { element: setTarget, size }
}

/**
 * Measure an element and answer one drawing unit for it: the design's pixel,
 * scaled so that text and charts grow together and never separately.
 */
export const useFittedUnit = ({
  getDesign,
  minimum = 0.85,
  maximum = 3,
}: {
  /** The size, in design pixels, that the content needs at this element size. */
  getDesign: (size: { width: number; height: number }) => {
    width: number
    height: number
  }
  minimum?: number
  maximum?: number
}) => {
  const { element, size } = useElementSize()
  const design = getDesign(size)
  const unit = Math.min(
    maximum,
    Math.max(
      minimum,
      Math.min(
        size.width / design.width,
        size.height / design.height,
      ) || 1,
    ),
  )
  return { element, ...size, unit }
}
