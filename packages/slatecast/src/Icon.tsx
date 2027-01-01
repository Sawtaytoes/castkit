/**
 * Lucide SVG icons for Slatecast.
 *
 * Emoji and symbol glyphs render as tofu on minimal kiosk OS fonts — WPE and
 * cage ship no emoji font, and a wall display showing an empty box is a
 * display that looks broken from across the room. Keeping the compact Lucide
 * node definitions inline here keeps every icon in the fleet's single Lucide
 * icon set while staying within Slatecast's <60 KB gz Preact bundle budget.
 */

type IconNode =
  | readonly [
      "circle",
      {
        readonly cx: string
        readonly cy: string
        readonly r: string
      },
    ]
  | readonly [
      "line",
      {
        readonly x1: string
        readonly x2: string
        readonly y1: string
        readonly y2: string
      },
    ]
  | readonly ["path", { readonly d: string }]
  | readonly [
      "rect",
      {
        readonly height: string
        readonly rx?: string
        readonly ry?: string
        readonly width: string
        readonly x: string
        readonly y: string
      },
    ]

export type IconSpec = {
  readonly isFilled?: boolean
  readonly nodes: readonly IconNode[]
}

export const ICON_PATHS = {
  chevronLeft: {
    nodes: [["path", { d: "m15 18-6-6 6-6" }]],
  },
  chevronRight: {
    nodes: [["path", { d: "m9 18 6-6-6-6" }]],
  },
  previous: {
    nodes: [
      [
        "path",
        {
          d: "M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z",
        },
      ],
      ["path", { d: "M3 20V4" }],
    ],
  },
  play: {
    isFilled: true,
    nodes: [
      [
        "path",
        {
          d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
        },
      ],
    ],
  },
  plus: {
    nodes: [
      ["path", { d: "M5 12h14" }],
      ["path", { d: "M12 5v14" }],
    ],
  },
  layers: {
    nodes: [
      [
        "path",
        {
          d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
        },
      ],
      [
        "path",
        {
          d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
        },
      ],
      [
        "path",
        {
          d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
        },
      ],
    ],
  },
  disc: {
    nodes: [
      ["circle", { cx: "12", cy: "12", r: "10" }],
      ["circle", { cx: "12", cy: "12", r: "2" }],
    ],
  },
  pause: {
    isFilled: true,
    nodes: [
      [
        "rect",
        {
          height: "18",
          rx: "1",
          width: "5",
          x: "14",
          y: "3",
        },
      ],
      [
        "rect",
        {
          height: "18",
          rx: "1",
          width: "5",
          x: "5",
          y: "3",
        },
      ],
    ],
  },
  stop: {
    isFilled: true,
    nodes: [
      [
        "rect",
        {
          height: "18",
          rx: "2",
          width: "18",
          x: "3",
          y: "3",
        },
      ],
    ],
  },
  next: {
    nodes: [
      ["path", { d: "M21 4v16" }],
      [
        "path",
        {
          d: "M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z",
        },
      ],
    ],
  },
  volume: {
    nodes: [
      [
        "path",
        {
          d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
        },
      ],
      ["path", { d: "M16 9a5 5 0 0 1 0 6" }],
      ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }],
    ],
  },
  muted: {
    nodes: [
      [
        "path",
        {
          d: "M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z",
        },
      ],
      ["path", { d: "m16.5 14.5 5-5" }],
      ["path", { d: "m16.5 9.5 5 5" }],
    ],
  },
  /** Stands in for missing album art. */
  note: {
    nodes: [
      [
        "path",
        {
          d: "M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19",
        },
      ],
      ["circle", { cx: "18", cy: "16", r: "3" }],
      ["circle", { cx: "6", cy: "19", r: "3" }],
    ],
  },
  favorite: {
    isFilled: true,
    nodes: [
      [
        "path",
        {
          d: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",
        },
      ],
    ],
  },
  favoriteOutline: {
    nodes: [
      [
        "path",
        {
          d: "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",
        },
      ],
    ],
  },
  speakers: {
    nodes: [
      [
        "rect",
        {
          height: "20",
          rx: "2",
          width: "16",
          x: "4",
          y: "2",
        },
      ],
      ["path", { d: "M12 6h.01" }],
      ["circle", { cx: "12", cy: "14", r: "4" }],
      ["path", { d: "M12 14h.01" }],
    ],
  },
  announcement: {
    nodes: [
      [
        "path",
        {
          d: "M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z",
        },
      ],
      [
        "path",
        {
          d: "M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14",
        },
      ],
      ["path", { d: "M8 6v8" }],
    ],
  },
  check: {
    nodes: [["path", { d: "M20 6 9 17l-5-5" }]],
  },
  alertCircle: {
    nodes: [
      ["circle", { cx: "12", cy: "12", r: "10" }],
      ["line", { x1: "12", x2: "12", y1: "8", y2: "12" }],
      [
        "line",
        { x1: "12", x2: "12.01", y1: "16", y2: "16" },
      ],
    ],
  },
  link: {
    nodes: [
      [
        "path",
        {
          d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
        },
      ],
      [
        "path",
        {
          d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
        },
      ],
    ],
  },
  alertTriangle: {
    nodes: [
      [
        "path",
        {
          d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
        },
      ],
      ["path", { d: "M12 9v4" }],
      ["path", { d: "M12 17h.01" }],
    ],
  },
  minus: {
    nodes: [["path", { d: "M5 12h14" }]],
  },
  power: {
    nodes: [
      ["path", { d: "M12 2v10" }],
      ["path", { d: "M18.4 6.6a9 9 0 1 1-12.77.04" }],
    ],
  },
  server: {
    nodes: [
      [
        "rect",
        {
          height: "8",
          rx: "2",
          ry: "2",
          width: "20",
          x: "2",
          y: "2",
        },
      ],
      [
        "rect",
        {
          height: "8",
          rx: "2",
          ry: "2",
          width: "20",
          x: "2",
          y: "14",
        },
      ],
      ["line", { x1: "6", x2: "6.01", y1: "6", y2: "6" }],
      ["line", { x1: "6", x2: "6.01", y1: "18", y2: "18" }],
    ],
  },
  close: {
    nodes: [
      ["path", { d: "M18 6 6 18" }],
      ["path", { d: "m6 6 12 12" }],
    ],
  },
  undo: {
    nodes: [
      ["path", { d: "M9 14 4 9l5-5" }],
      [
        "path",
        {
          d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11",
        },
      ],
    ],
  },
} as const satisfies Record<string, IconSpec>

export const Icon = ({
  path,
  size = "1em",
}: {
  path: IconSpec
  size?: string
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill={path.isFilled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path.nodes.map(([tag, attrs], index) => {
      if (tag === "circle")
        return <circle key={index} {...attrs} />
      if (tag === "line")
        return <line key={index} {...attrs} />
      if (tag === "rect")
        return <rect key={index} {...attrs} />
      return <path key={index} {...attrs} />
    })}
  </svg>
)
