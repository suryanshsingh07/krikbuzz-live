import { useEffect, useState } from 'react';
import { LynxMascot } from './MatchReactions.tsx';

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

function SittingMascot({ mood }: { mood: 'idle' | 'typing' | 'ready' | 'error' }) {
  const eyeShiftY = mood === 'typing' ? 2.2 : 0;
  return (
    <svg
      viewBox="0 0 260 222"
      className={`mascot-svg mascot-pose-sitting mascot-state-${mood}`}
      role="img"
      aria-label="3D animated Krikbuzz boy sitting on the login card"
    >
      <SharedDefs />
      <ellipse cx="140" cy="214" rx="88" ry="6.5" fill="#0F4D3A" opacity="0.32" />

      <g transform="translate(88 12) rotate(-12)">
        <g className="m-crown">
          <path
            d="M4 26 L8 8 L20 18 L28 2 L36 18 L48 8 L44 26 Z"
            fill="none"
            stroke="url(#kb-crown)"
            strokeWidth="3.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      </g>

      <g transform="translate(52 60)">
        <g className="m-sparks" stroke="#6CEB00" strokeWidth="3.4" strokeLinecap="round">
          <line x1="16" y1="8" x2="2" y2="0" />
          <line x1="12" y1="24" x2="-2" y2="22" />
        </g>
      </g>

      <g transform="translate(46 72) rotate(-15)">
        <rect x="14" y="0" width="13" height="38" rx="4" fill="#1C222B" stroke="#090C10" strokeWidth="2.4" />
        <line x1="14" y1="8" x2="27" y2="8" stroke="#475364" strokeWidth="1.8" />
        <line x1="14" y1="16" x2="27" y2="16" stroke="#475364" strokeWidth="1.8" />
        <line x1="14" y1="24" x2="27" y2="24" stroke="#475364" strokeWidth="1.8" />
        <line x1="14" y1="32" x2="27" y2="32" stroke="#475364" strokeWidth="1.8" />
        <path
          d="M4 38 L37 38 L44 138 Q44 146 36 146 L5 146 Q-3 146 -3 138 Z"
          fill="url(#kb-bat)"
          stroke="#090C10"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <line x1="20.5" y1="38" x2="20.5" y2="145" stroke="#B88248" strokeWidth="1.8" opacity="0.65" />
        <MiniKLogo x={7} y={76} scale={0.95} />
      </g>

      <g>
        <path
          d="M112 170 Q88 176 92 200 L144 206 L152 178 Z"
          fill="url(#kb-pant)"
          stroke="#06080B"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <g transform="translate(120 189)">
          <path d="M0 13 Q0 2 14 2 L30 4 Q38 6 38 15 L38 22 L4 22 Q0 22 0 13 Z" fill="url(#kb-shoe)" stroke="#090C10" strokeWidth="2.4" />
          <path d="M1 18 L37 18" stroke="#1E242B" strokeWidth="3.2" />
          <path d="M13 5 L18 11 M20 4 L25 10" stroke="#1E242B" strokeWidth="1.8" strokeLinecap="round" />
        </g>

        <path
          d="M148 158 Q184 144 198 170 L204 198 L174 198 L166 174 L138 190 L132 168 Z"
          fill="url(#kb-pant)"
          stroke="#06080B"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <rect x="176" y="191" width="21" height="10" rx="3" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />

        <g transform="translate(172 195)">
          <g className="m-shoe-swing">
            <path d="M0 13 Q2 2 18 2 L38 6 Q50 9 49 18 L48 22 L4 22 Q0 22 0 13 Z" fill="url(#kb-shoe)" stroke="#090C10" strokeWidth="2.6" />
            <path d="M2 18.5 L48 18.5" stroke="#1E242B" strokeWidth="3.4" />
            <path d="M15 4 L21 10 M22 4 L28 10" stroke="#090C10" strokeWidth="1.9" strokeLinecap="round" />
            <circle cx="15" cy="14" r="2.2" fill="#D91627" />
            <path d="M9 11.5 L12.5 11.5 L11 16 L8.5 16 Z" fill="#090C10" />
          </g>
        </g>
      </g>

      <g className="m-torso">
        <path
          d="M108 118 Q138 109 168 120 L177 174 Q138 183 99 172 Z"
          fill="url(#kb-hoodie)"
          stroke="#06080B"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path d="M116 126 Q138 120 158 126" fill="none" stroke="#3E495A" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
        <path d="M112 114 Q138 135 164 114 Q159 102 138 105 Q117 102 112 114 Z" fill="#232A35" stroke="#06080B" strokeWidth="2.6" />
        <path d="M121 114 Q138 127 155 114" fill="none" stroke="#6CEB00" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M118 150 L156 150 L161 170 L113 170 Z" fill="#10141B" stroke="#06080B" strokeWidth="2.2" />
        <path d="M132 124 L130 144" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M144 124 L146 144" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="130" cy="145" r="1.6" fill="#CBD5E1" />
        <circle cx="146" cy="145" r="1.6" fill="#CBD5E1" />
        <MiniKLogo x={125} y={132} scale={1.1} />
      </g>

      <g transform="translate(76 86)">
        <g className="m-arm-thumb">
          <path
            d="M36 38 L6 46 L2 24 L22 22 L24 30 L38 28 Z"
            fill="url(#kb-hoodie)"
            stroke="#06080B"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <rect x="0" y="22" width="22" height="12" rx="4" fill="#11151B" stroke="#06080B" strokeWidth="2.2" />
          <circle cx="8" cy="28" r="2.2" fill="#D91627" />
          <path d="M12 25 L16 28 L12 31" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
          <path
            d="M2 22 L2 10 Q2 2 8 2 Q13 2 13 10 L13 14 L22 14 Q29 14 29 21 Q29 28 21 28 L4 28 Z"
            fill="url(#kb-skin)"
            stroke="#090C10"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </g>
      </g>

      <g>
        <path
          d="M164 122 Q188 128 195 149 L179 159 L166 138 Z"
          fill="url(#kb-hoodie)"
          stroke="#06080B"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path
          d="M174 150 Q168 157 170 166 Q175 170 181 164 L189 156 Z"
          fill="url(#kb-skin)"
          stroke="#090C10"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </g>

      <g transform="translate(0 0)">
        <g className="m-head">
          <rect x="131" y="96" width="16" height="16" rx="6" fill="#E3A374" stroke="#090C10" strokeWidth="2.4" />
          <ellipse cx="106" cy="84" rx="8.5" ry="10.5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.5" />
          <ellipse cx="170" cy="84" rx="7.5" ry="9.5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.5" />
          <path
            d="M108 66 Q106 106 138 109 Q170 106 168 68 Q166 43 138 43 Q110 43 108 66 Z"
            fill="url(#kb-skin)"
            stroke="#090C10"
            strokeWidth="2.8"
          />
          <ellipse cx="121" cy="89" rx="9" ry="5" fill="url(#kb-cheek)" />
          <ellipse cx="155" cy="89" rx="8.5" ry="5" fill="url(#kb-cheek)" />
          <g transform="translate(113 86) rotate(-14)">
            <rect x="0" y="0" width="14" height="2.6" rx="1" fill="#FF9933" />
            <rect x="0" y="2.6" width="14" height="2.5" fill="#FFFFFF" />
            <rect x="0" y="5.1" width="14" height="2.6" rx="1" fill="#138808" />
          </g>
          {/* Both eyes wide open & glossy */}
          <OpenEyes leftX={125} rightX={151} y={74} eyeShiftY={eyeShiftY} rx={7.2} ry={8.8} />
          <path
            d={mood === 'error' ? 'M119 61 L133 65' : 'M119 63 Q126 58 134 62'}
            fill="none"
            stroke="#1E130E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d={mood === 'error' ? 'M158 61 L144 65' : 'M144 62 Q151 58 158 63'}
            fill="none"
            stroke="#1E130E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path d="M138 82 Q140 85 138 87" fill="none" stroke="#C58256" strokeWidth="1.8" strokeLinecap="round" />
          {mood === 'error' ? (
            <path d="M130 96 Q138 91 146 96" fill="none" stroke="#090C10" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <path d="M126 90 Q138 100 150 89 Q142 90.5 126 90 Z" fill="#FFFFFF" stroke="#090C10" strokeWidth="2.2" strokeLinejoin="round" />
          )}
          <path
            d="M103 72 Q92 55 107 41 Q103 28 120 31 Q129 17 145 25 Q161 17 169 33 Q184 34 177 50 Q187 60 172 72 L166 57 Q154 64 148 51 Q138 66 129 51 Q122 66 112 58 Z"
            fill="url(#kb-hair)"
            stroke="#090C10"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M118 35 Q132 24 146 33" fill="none" stroke="#7A523E" strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
          <path d="M148 35 Q160 30 169 42" fill="none" stroke="#7A523E" strokeWidth="2.3" strokeLinecap="round" opacity="0.8" />
        </g>
      </g>
    </svg>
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

      {/* LEFT TEAMMATE — Deep Pitch Green jersey + cap */}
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

      {/* RIGHT TEAMMATE — Floodlight Yellow jersey + waving */}
      <g transform="translate(248 24)">
        <g className="m-buddy-right">
          {/* Shoulders */}
          <path d="M8 126 Q8 95 48 93 Q88 95 88 126 Z" fill="url(#kb-jersey-gold)" stroke="#06080B" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M36 95 L48 105 L60 95" fill="none" stroke="#0F4D3A" strokeWidth="2.4" strokeLinecap="round" />
          <text x="41" y="119" fill="#171A18" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="14">18</text>
          {/* Hands */}
          <rect x="14" y="117" width="22" height="10" rx="5" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2" />
          <g transform="translate(68 88)">
            <g className="m-wave-hand">
              <path d="M4 22 Q0 10 9 4 Q17 0 22 8 L25 18 Q25 25 15 25 L8 25 Z" fill="url(#kb-skin)" stroke="#090C10" strokeWidth="2.2" />
            </g>
          </g>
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

      {/* CENTER CAPTAIN — Black Krikbuzz hoodie, bat, glossy ball, crown */}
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
          {pose === 'lying' ? (
            <SignupSquadGroup mood={mood} />
          ) : (
            <div className="login-squad-row">
              <div className="login-lynx-side">
                <LynxMascot mood={mood === 'error' ? 'error' : mood === 'ready' ? 'ready' : 'idle'} cool />
              </div>
              <SittingMascot mood={mood} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
