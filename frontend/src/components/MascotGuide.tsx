import { useEffect, useState } from 'react';

interface Props {
  message: string;
  mood?: 'idle' | 'typing' | 'ready' | 'error';
  pose?: 'sitting' | 'lying';
}

function SharedDefs() {
  return (
    <defs>
      <radialGradient id="kb-skin" cx="42%" cy="32%" r="68%">
        <stop offset="0%" stopColor="#FFE0BE" />
        <stop offset="68%" stopColor="#FFCA99" />
        <stop offset="100%" stopColor="#E4A372" />
      </radialGradient>
      <radialGradient id="kb-cheek" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FF8D76" stopOpacity="0.48" />
        <stop offset="100%" stopColor="#FF8D76" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="kb-hair" x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="#4A2F22" />
        <stop offset="45%" stopColor="#261711" />
        <stop offset="100%" stopColor="#120B08" />
      </linearGradient>
      <linearGradient id="kb-hair-alt" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#3B2B47" />
        <stop offset="100%" stopColor="#18121E" />
      </linearGradient>
      <linearGradient id="kb-hoodie" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stopColor="#2A313D" />
        <stop offset="50%" stopColor="#171C24" />
        <stop offset="100%" stopColor="#0C0F14" />
      </linearGradient>
      <linearGradient id="kb-jersey-green" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stopColor="#1F8564" />
        <stop offset="100%" stopColor="#0D4533" />
      </linearGradient>
      <linearGradient id="kb-jersey-gold" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stopColor="#FFD23F" />
        <stop offset="100%" stopColor="#C98A00" />
      </linearGradient>
      <linearGradient id="kb-pant" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#222833" />
        <stop offset="100%" stopColor="#0E1218" />
      </linearGradient>
      <linearGradient id="kb-bat" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#F9DFBA" />
        <stop offset="48%" stopColor="#E8BE84" />
        <stop offset="52%" stopColor="#F3CE9B" />
        <stop offset="100%" stopColor="#C99658" />
      </linearGradient>
      <linearGradient id="kb-shoe" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="72%" stopColor="#E7EBF0" />
        <stop offset="100%" stopColor="#C6CED8" />
      </linearGradient>
      <radialGradient id="kb-ball" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#FF4B5C" />
        <stop offset="60%" stopColor="#D91627" />
        <stop offset="100%" stopColor="#850B16" />
      </radialGradient>
      <linearGradient id="kb-crown" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#9CFF38" />
        <stop offset="100%" stopColor="#42B800" />
      </linearGradient>
    </defs>
  );
}

function MiniKLogo({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M2 22 L8 2 L14 2 L10 12 L20 2 L24 6 L14 14 L22 22 L15 22 L9 15 L7 22 Z" fill="#FFFFFF" />
      <circle cx="19" cy="11" r="4.6" fill="url(#kb-ball)" />
      <path d="M16 8.8 L22 13.2" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="1.4 1.1" />
      <path d="M22 3 A5 5 0 0 1 26 7" fill="none" stroke="#71F000" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M23 0 A8 8 0 0 1 29 6" fill="none" stroke="#71F000" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  );
}

/** Reusable glossy 3D anime eye pair (both eyes open & expressive!). */
function OpenEyes({
  leftX,
  rightX,
  y,
  eyeShiftY,
  rx = 7.4,
  ry = 8.8,
}: {
  leftX: number;
  rightX: number;
  y: number;
  eyeShiftY: number;
  rx?: number;
  ry?: number;
}) {
  return (
    <g transform={`translate(0 ${eyeShiftY})`}>
      {[leftX, rightX].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={y} rx={rx} ry={ry} fill="#FFFFFF" stroke="#090C10" strokeWidth="2.2" />
          <ellipse cx={cx + 0.5} cy={y + 0.8} rx={rx * 0.65} ry={ry * 0.68} fill="#2B1A12" />
          <ellipse cx={cx + 0.5} cy={y + 2.6} rx={rx * 0.42} ry={ry * 0.34} fill="#5A3320" opacity="0.72" />
          <circle cx={cx + 2.4} cy={y - 2.3} r={rx * 0.3} fill="#FFFFFF" />
          <circle cx={cx - 1.9} cy={y + 3.2} r={rx * 0.14} fill="#FFFFFF" />
        </g>
      ))}
    </g>
  );
}

/**
 * Signup Squad Group Photo: Captain in the center flanked by two cheerful cricket teammates!
 * All three have BOTH eyes open & bright, peeking right over the Signup card edge.
 */
function SignupSquadGroup({ mood }: { mood: 'idle' | 'typing' | 'ready' | 'error' }) {
  const eyeShiftY = mood === 'typing' ? 2 : 0;
  return (
    <svg
      viewBox="0 0 380 158"
      className={`mascot-svg mascot-pose-group mascot-state-${mood}`}
      role="img"
      aria-label="Krikbuzz cricket squad group photo welcoming you on sign up"
    >
      <SharedDefs />

      {/* Shared group ground shadow right on top border of Signup card */}
      <ellipse cx="190" cy="151" rx="164" ry="6.5" fill="#0F4D3A" opacity="0.32" />

      {/* LEFT TEAMMATE Ã¢â‚¬â€ Deep Pitch Green jersey + cap */}
      <g transform="translate(36 22)">
        <g className="m-buddy-left">
          {/* Shoulders */}
          <path d="M8 128 Q8 96 48 94 Q88 96 88 128 Z" fill="url(#kb-jersey-green)" stroke="#06080B" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M36 96 L48 106 L60 96" fill="none" stroke="#F2B705" strokeWidth="2.4" strokeLinecap="round" />
          <text x="41" y="121" fill="#F4F1EA" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14">07</text>
          {/* Peeking resting hands */}
          <rect x="14" y="119" width="22" height="10" rx="5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2" />
          <rect x="60" y="119" width="22" height="10" rx="5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2" />
          {/* Head */}
          <ellipse cx="22" cy="70" rx="6" ry="8" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
          <ellipse cx="74" cy="70" rx="6" ry="8" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
          <path d="M24 56 Q22 90 48 92 Q74 90 72 56 Q70 36 48 36 Q26 36 24 56 Z" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.4" />
          <ellipse cx="35" cy="76" rx="6.5" ry="4" fill="url(#kb-cheek)" />
          <ellipse cx="61" cy="76" rx="6.5" ry="4" fill="url(#kb-cheek)" />
          <OpenEyes leftX={38} rightX={58} y={64} eyeShiftY={eyeShiftY} rx={5.8} ry={7} />
          <path d="M32 54 Q38 50 44 54" fill="none" stroke="#1E130E" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M52 54 Q58 50 64 54" fill="none" stroke="#1E130E" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M40 78 Q48 85 56 78" fill="none" stroke="#090C10" strokeWidth="2.3" strokeLinecap="round" />
          {/* Sporty cricket cap */}
          <path d="M22 52 Q24 24 48 24 Q72 24 74 52 Z" fill="url(#kb-jersey-green)" stroke="#06080B" strokeWidth="2.4" />
          <path d="M18 52 Q48 44 82 54 Q66 58 18 52 Z" fill="#F2B705" stroke="#06080B" strokeWidth="2" />
          <circle cx="48" cy="36" r="4.5" fill="#F4F1EA" />
          <circle cx="48" cy="36" r="2.2" fill="#D91627" />
        </g>
      </g>

      {/* RIGHT TEAMMATE Ã¢â‚¬â€ Floodlight Yellow jersey + waving */}
      <g transform="translate(248 24)">
        <g className="m-buddy-right">
          {/* Shoulders */}
          <path d="M8 126 Q8 95 48 93 Q88 95 88 126 Z" fill="url(#kb-jersey-gold)" stroke="#06080B" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M36 95 L48 105 L60 95" fill="none" stroke="#0F4D3A" strokeWidth="2.4" strokeLinecap="round" />
          <text x="41" y="119" fill="#171A18" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14">18</text>
          {/* Both hands resting symmetrically on the card border */}
          <rect x="14" y="117" width="22" height="10" rx="5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2" />
          <rect x="60" y="117" width="22" height="10" rx="5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2" />
          {/* Head */}
          <ellipse cx="22" cy="68" rx="6" ry="8" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
          <ellipse cx="74" cy="68" rx="6" ry="8" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
          <path d="M24 54 Q22 88 48 90 Q74 88 72 54 Q70 34 48 34 Q26 34 24 54 Z" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.4" />
          <ellipse cx="35" cy="74" rx="6.5" ry="4" fill="url(#kb-cheek)" />
          <ellipse cx="61" cy="74" rx="6.5" ry="4" fill="url(#kb-cheek)" />
          <OpenEyes leftX={38} rightX={58} y={62} eyeShiftY={eyeShiftY} rx={5.8} ry={7} />
          <path d="M32 52 Q38 48 44 52" fill="none" stroke="#18121E" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M52 52 Q58 48 64 52" fill="none" stroke="#18121E" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M39 75 Q48 84 57 75 Q48 76.5 39 75 Z" fill="#FFFFFF" stroke="#090C10" strokeWidth="2" strokeLinejoin="round" />
          {/* Stylish dark hair + headband */}
          <path d="M20 56 Q16 32 34 26 Q48 16 62 26 Q80 32 76 56 L70 46 Q48 36 26 46 Z" fill="url(#kb-hair-alt)" stroke="#06080B" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M23 48 Q48 42 73 48" fill="none" stroke="#0F4D3A" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>

      {/* CENTER CAPTAIN Ã¢â‚¬â€ Black Krikbuzz hoodie, bat, glossy ball, crown */}
      <g transform="translate(115 2)">
        {/* Cricket bat angled behind shoulder */}
        <g transform="translate(116 34) rotate(22)">
          <rect x="6" y="0" width="10" height="30" rx="3" fill="#1C222B" stroke="#090C10" strokeWidth="2.2" />
          <path d="M0 30 L24 30 L28 102 Q28 108 22 108 L2 108 Q-4 108 -4 102 Z" fill="url(#kb-bat)" stroke="#090C10" strokeWidth="2.4" />
          <MiniKLogo x={2} y={58} scale={0.7} />
        </g>

        {/* Floating crown */}
        <g transform="translate(48 0) rotate(-8)">
          <g className="m-crown">
            <path d="M4 22 L8 6 L18 16 L24 0 L30 16 L40 6 L36 22 Z" fill="none" stroke="url(#kb-crown)" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        </g>

        {/* Hoodie shoulders */}
        <g className="m-torso">
          <path d="M18 149 Q18 104 75 102 Q132 104 132 149 Z" fill="url(#kb-hoodie)" stroke="#06080B" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M52 104 Q75 119 98 104" fill="none" stroke="#6CEB00" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M67 116 L66 138" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M83 116 L84 138" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
          <MiniKLogo x={63} y={118} scale={0.95} />
        </g>

        {/* Neck */}
        <rect x="67" y="90" width="16" height="16" rx="5" fill="#E3A374" stroke="#090C10" strokeWidth="2.4" />

        {/* Red cricket ball held at bottom left */}
        <g transform="translate(14 121)">
          <circle cx="13" cy="13" r="12.5" fill="url(#kb-ball)" stroke="#090C10" strokeWidth="2.2" />
          <path d="M4 9 Q13 13 22 17" fill="none" stroke="#FFFFFF" strokeWidth="1.4" strokeDasharray="2 1.5" />
        </g>
        <rect x="26" y="137" width="32" height="12" rx="6" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
        <rect x="92" y="137" width="32" height="12" rx="6" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />

        {/* Head */}
        <g className="m-head">
          <ellipse cx="43" cy="72" rx="8" ry="10" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.4" />
          <ellipse cx="107" cy="72" rx="8" ry="10" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.4" />
          <path d="M45 56 Q43 94 75 97 Q107 94 105 56 Q103 33 75 33 Q47 33 45 56 Z" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.8" />
          <ellipse cx="59" cy="78" rx="8.5" ry="4.8" fill="url(#kb-cheek)" />
          <ellipse cx="91" cy="78" rx="8.5" ry="4.8" fill="url(#kb-cheek)" />
          {/* Tricolor cheek stripe */}
          <g transform="translate(50 76) rotate(-10)">
            <rect x="0" y="0" width="13.5" height="2.4" rx="1" fill="#FF9933" />
            <rect x="0" y="2.4" width="13.5" height="2.4" fill="#FFFFFF" />
            <rect x="0" y="4.8" width="13.5" height="2.4" rx="1" fill="#138808" />
          </g>
          {/* Both eyes bright & open! */}
          <OpenEyes leftX={62} rightX={88} y={64} eyeShiftY={eyeShiftY} rx={7} ry={8.6} />
          <path
            d={mood === 'error' ? 'M55 51 L68 55' : 'M55 53 Q62 49 69 53'}
            fill="none"
            stroke="#1E130E"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path
            d={mood === 'error' ? 'M95 51 L82 55' : 'M81 53 Q88 49 95 53'}
            fill="none"
            stroke="#1E130E"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path d="M75 71 Q77 74 75 76" fill="none" stroke="#C58256" strokeWidth="1.8" strokeLinecap="round" />
          {mood === 'error' ? (
            <path d="M67 85 Q75 80 83 85" fill="none" stroke="#090C10" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <path d="M64 79 Q75 90 86 78 Q78 80 64 79 Z" fill="#FFFFFF" stroke="#090C10" strokeWidth="2.2" strokeLinejoin="round" />
          )}
          {/* Spiky dark-brown hair */}
          <path d="M40 62 Q29 45 44 31 Q41 18 57 22 Q67 8 83 17 Q99 9 107 24 Q121 26 115 41 Q125 51 110 62 L103 48 Q92 54 85 42 Q75 56 66 42 Q58 56 49 48 Z" fill="url(#kb-hair)" stroke="#090C10" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M56 26 Q69 16 83 25" fill="none" stroke="#7A523E" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
          <path d="M85 26 Q98 22 106 33" fill="none" stroke="#7A523E" strokeWidth="2.3" strokeLinecap="round" opacity="0.8" />
        </g>
      </g>
    </svg>
  );
}

export function MascotGuide({ message, mood = 'idle', pose = 'sitting' }: Props) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const words = message.split(/\s+/).filter(Boolean);
  const [visibleCount, setVisibleCount] = useState(words.length);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisibleCount(words.length);
      return;
    }

    setVisibleCount(1);
    const id = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= words.length) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 140);

    return () => window.clearInterval(id);
  }, [message, words.length]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setTilt({ rx: Math.round(-ny * 8), ry: Math.round(nx * 11) });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const transformStyle =
    mood === 'typing'
      ? 'perspective(700px) rotateX(8deg) translateY(2px)'
      : `perspective(700px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`;

  return (
    <div className={`mascot-guide mascot-${pose} mascot-${mood}`} aria-live="polite">
      <div className="mascot-bubble" key={message}>
        {words.slice(0, visibleCount).map((word, idx) => (
          <span key={`${idx}-${word}`} className="bubble-word">
            {word}{' '}
          </span>
        ))}
      </div>
      <div className="mascot-stage">
        <div className="mascot-3d" style={{ transform: transformStyle }}>
          <SignupSquadGroup mood={mood} />
        </div>
      </div>
    </div>
  );
}
