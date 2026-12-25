"use client";

/** 聖誕老人的雪橇剪影，飛過一次就結束；減少動態效果時只顯示文字 */
function Reindeer({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="11" cy="14" rx="8" ry="3.6" />
      <path d="M16 13 L20 5.5 L23 7 L19 16 Z" />
      <path d="M19.5 3.6 L26.6 6 L26 8.2 L20 8 Z" />
      <path
        d="M20.5 4.5 C19 2 19.5 0 18 -2 M19.7 1 L22.4 -1.6 M5 16 L1 21 M7.5 17 L5 22.5 M15 17 L19 21 M17 15.5 L22.5 18.5 M3.4 12.6 L1.4 11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </g>
  );
}

export function SantaFlight({
  still,
  goingToSleep,
  onDone,
}: {
  still: boolean;
  goingToSleep: boolean;
  onDone: () => void;
}) {
  return (
    <div className="santa-layer" onAnimationEnd={(e) => {
      if (e.animationName === "santa-message") onDone();
    }}>
      {!still && (
        <svg className="santa-sleigh" viewBox="0 -6 150 40" aria-hidden="true" fill="currentColor">
          <path
            d="M38 13 C60 17 78 10 122 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.8"
          />
          <path d="M4 8 C3 18 8 23 16 23 L34 23 C40 23 42 18 41 12 L37 12 C36 16 33 17 29 16 L15 16 C11 16 10 12 10 7 Z" />
          <path
            d="M7 29 L38 29 C43 29 45 26 44 23 M14 23 L13 29 M31 23 L32 29"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M9 14 C6 7 11 1 16 5 C20 3 21 9 19 15 Z" fill="#8b7355" />
          <path d="M21 16 C20 9 23 6 27 6 C31 6 33 10 32 16 Z" fill="#b4434a" />
          <path d="M30 9.5 L38 11.5 L37.5 13.4 L30 12.5 Z" fill="#b4434a" />
          <circle cx="27.5" cy="3.4" r="2.9" fill="#e7cdbd" />
          <path d="M24.6 2.6 C25 -1.8 28 -3.8 21.5 -4 C22 -1.5 22.6 1 24.6 2.6 L30.4 1.9 C29.8 -1.6 27 -4.2 21.5 -4 Z" fill="#b4434a" />
          <path d="M25.6 4.4 C26 8.6 30 8.4 30.6 4.2 Z" fill="#e2e8f0" />
          <Reindeer x={62} y={0} />
          <Reindeer x={92} y={-2} />
          <circle cx="120" cy="5" r="1.6" fill="#f87171" />
        </svg>
      )}
      <p role="status" className="santa-message">
        {goingToSleep
          ? "快睡吧，禮物要等你睡著才會送來 🎁"
          : "記好了，聖誕老人知道你有好好睡 🎁"}
      </p>
    </div>
  );
}
