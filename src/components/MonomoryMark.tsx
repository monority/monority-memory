import React from 'react';

/**
 * Custom geometric brand mark for monomory:
 * Minimal architectural frame + M ridge + anchored central memory node.
 */
export function MonomoryMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7"
        className="fill-zinc-950 dark:fill-zinc-100"
      />
      <path
        d="M8.5 22.5V10.5L16 17.5L23.5 10.5V22.5"
        className="stroke-white dark:stroke-zinc-950"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="14.25"
        y="20.25"
        width="3.5"
        height="3.5"
        rx="0.9"
        className="fill-indigo-400 dark:fill-indigo-600"
      />
    </svg>
  );
}
