import { Lock } from "lucide-react"

/** Access metadata stays with the app; the icon is not an action. */
export const AccessIndicator = ({
  hasPin,
}: {
  hasPin?: boolean
}) => {
  const label =
    hasPin === false
      ? "PIN protected; PIN not set"
      : "PIN protected"
  return (
    <Lock
      className="size-4 shrink-0 text-content-secondary"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
    </Lock>
  )
}
