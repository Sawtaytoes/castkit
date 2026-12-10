import type { RefObject } from "preact"
import { useLayoutEffect, useRef } from "preact/hooks"

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ")

const focusAndReveal = (control: HTMLElement) => {
  control.focus()
  control.scrollIntoView({ block: "nearest" })
}

/**
 * Keeps the keyboard inside a modal dialog while it is open.
 *
 * Focus moves in on open and returns to the previously focused element on
 * close when focus is still inside the dialog or on the page body. Tab and
 * Shift+Tab cycle within the dialog, and Escape closes only the dialog that
 * holds focus.
 */
export const useDialogFocus = ({
  dialogRef,
  initialFocusRef,
  onEscape,
}: {
  dialogRef: RefObject<HTMLElement>
  initialFocusRef: RefObject<HTMLElement>
  onEscape: () => void
}) => {
  const onEscapeRef = useRef(onEscape)
  onEscapeRef.current = onEscape

  useLayoutEffect(() => {
    const focused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const dialog = dialogRef.current
    initialFocusRef.current?.focus()
    return () => {
      const activeElement = document.activeElement
      const isFocusOurs =
        activeElement === null ||
        activeElement === document.body ||
        (dialog !== null &&
          activeElement instanceof Node &&
          dialog.contains(activeElement))
      if (isFocusOurs && focused?.isConnected) {
        focused.focus()
      }
    }
  }, [dialogRef, initialFocusRef])

  useLayoutEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current
      if (!dialog || dialog.closest("[inert]")) {
        return
      }
      const activeElement = document.activeElement
      const isFocusInside =
        activeElement instanceof Node &&
        dialog.contains(activeElement)
      const isFocusInAnotherDialog =
        !isFocusInside &&
        activeElement instanceof Element &&
        activeElement.closest(
          '[aria-modal="true"], [role="dialog"]',
        ) !== null
      if (isFocusInAnotherDialog) {
        return
      }
      if (event.key === "Escape") {
        onEscapeRef.current()
        return
      }
      if (event.key !== "Tab") {
        return
      }
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          FOCUSABLE_SELECTOR,
        ),
      )
      const firstControl = controls[0]
      const lastControl = controls[controls.length - 1]
      if (!firstControl || !lastControl) {
        event.preventDefault()
        return
      }
      if (!isFocusInside) {
        event.preventDefault()
        focusAndReveal(firstControl)
        return
      }
      if (
        event.shiftKey &&
        activeElement === firstControl
      ) {
        event.preventDefault()
        focusAndReveal(lastControl)
        return
      }
      if (
        !event.shiftKey &&
        activeElement === lastControl
      ) {
        event.preventDefault()
        focusAndReveal(firstControl)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [dialogRef])
}
