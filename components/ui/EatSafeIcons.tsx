import type { SVGProps } from "react";

export type EatSafeIconName = "home" | "nearby" | "camera" | "profile" | "settings" | "language" | "book" | "search" | "shield" | "close";

type Props = SVGProps<SVGSVGElement> & {
  name: EatSafeIconName;
  size?: number;
};

const paths: Record<EatSafeIconName, React.ReactNode> = {
  home: <path fillRule="evenodd" d="M10 2h4v2h2v2h2v2h2v2h2v4h-2v8h-6v-6h-4v6H4v-8H2v-4h2V8h2V6h2V4h2V2Zm2 3L6 11v8h2v-6h8v6h2v-8l-6-6Z" />,
  nearby: <path fillRule="evenodd" d="M8 2h8v2h3v3h2v7h-2v3h-2v2h-2v2h-6v-2H7v-2H5v-3H3V7h2V4h3V2Zm2 6v5h4V8h-4Z" />,
  camera: <path fillRule="evenodd" d="M8 3h8v2h2v2h4v14H2V7h4V5h2V3Zm-3 7v8h14v-8H5Zm5 2h4v4h-4v-4Zm0-7h4v2h-4V5Z" />,
  profile: <path fillRule="evenodd" d="M10 2h4v2h3v2h2v7h-2v4h-2v3h-3v2h-3v-2H7v-3H5v-4H3V6h2V4h5V2Zm-3 5v6h2v4h3v2h1v-2h2v-4h2V7l-5-2-5 2Zm3 3h4v4h-4v-4Z" />,
  settings: <path fillRule="evenodd" d="M9 2h6v3h3l2-2 3 3-2 2v3h3v6h-3v3l2 2-3 3-2-2h-3v3H9v-3H6l-2 2-3-3 2-2v-3H0v-6h3V8L1 6l3-3 2 2h3V2Zm0 7v8h6V9H9Zm2 2h2v4h-2v-4Z" />,
  language: <path fillRule="evenodd" d="M8 2h8v2h3v3h2v10h-2v3h-3v2H8v-2H5v-3H3V7h2V4h3V2Zm1 3H7v3h2V5Zm6 0v3h2V5h-2Zm-6 5H5v4h4v-4Zm6 0v4h4v-4h-4Zm-6 6H7v2h2v-2Zm6 0v2h2v-2h-2Zm-4-11v3h2V5h-2Zm0 5v4h2v-4h-2Zm0 6v3h2v-3h-2Z" />,
  book: <path fillRule="evenodd" d="M2 3h8l2 2 2-2h8v17h-7l-3 2-3-2H2V3Zm3 3v11h5V7L9 6H5Zm9 1v10h5V6h-4l-1 1Z" />,
  search: <path fillRule="evenodd" d="M5 3h10v2h3v3h2v8h-2v2h-3v2H5v-2H2v-3H0V8h2V5h3V3Zm1 4H4v8h2v2h8v-2h2V8h-2V6H6v1Zm11 10h3v2h2v2h2v3h-4v-2h-2v-2h-3v-3h2Z" />,
  shield: <path fillRule="evenodd" d="M9 2h6v2h4v2h3v8h-2v4h-2v2h-2v2h-3v2h-2v-2H8v-2H6v-2H4v-4H2V6h3V4h4V2Zm-3 6v6h2v4h2v2h4v-2h2v-4h2V8l-6-3-6 3Zm4 1h4v6h-4V9Z" />,
  close: <path d="M4 2h4v4h2v2h4V6h2V2h4v6h-2v2h-2v4h2v2h2v6h-4v-4h-2v-2h-4v2H8v4H4v-6h2v-2h2v-4H6V8H4V2Z" />,
};

export function EatSafeIcon({ name, size = 22, ...props }: Props) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      shapeRendering="crispEdges"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
