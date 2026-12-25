import { isValidElement, type ReactNode } from "react"

/**
 * What a component element draws; any other node as it is. A test that reads a
 * view's element tree sees `<ForecastChart>` as one closed element, so it
 * expands each one to reach the text and shapes inside.
 */
export const expandComponent = (
  node: ReactNode,
): ReactNode =>
  isValidElement(node) && typeof node.type === "function"
    ? expandComponent(
        (node.type as (props: unknown) => ReactNode)(
          node.props,
        ),
      )
    : node
