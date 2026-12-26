import type { BallRecord } from '../lib/types.ts';

export type MatchMood = 'idle' | 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';

interface Props {
  latestBall: BallRecord | null;
}

export function deriveMatchMood(ball: BallRecord | null): { mood: MatchMood; caption: string } {
  if (!ball) return { mood: 'idle', caption: 'Squad ready — waiting for the next ball!' };
  if (ball.wicketType) {
    return {
      mood: 'wicket',
      caption: `OUT! ${ball.dismissedPlayer ?? ball.striker} (${ball.wicketType})`,
    };
  }
  if (ball.extrasType === 'wide') return { mood: 'extra', caption: `Wide called! +${ball.extrasRuns} extra.` };
  if (ball.extrasType === 'noball') return { mood: 'extra', caption: `No-ball! Free hit vibe (+${ball.runsOffBat + ball.extrasRuns}).` };
  if (ball.runsOffBat === 6) return { mood: 'six', caption: `SIX! ${ball.striker} launches it over the ropes!` };
  if (ball.runsOffBat === 4) return { mood: 'four', caption: `FOUR! Crisp drive from ${ball.striker}!` };
  const total = ball.runsOffBat + ball.extrasRuns;
  if (total === 0) return { mood: 'dot', caption: `Dot ball — tight bowling by ${ball.bowler}.` };
  return { mood: 'run', caption: `${total} run${total === 1 ? '' : 's'} — quick running between wickets!` };
}

/**
 * Pure SVG/CSS Yellow Lynx ("BuzzCat") mascot inspired by retro cartoon street style.
 * Zero raster images; reacts to every live cricket event.
 */
export function LynxMascot({
  mood = 'idle',
  cool = false,
}: {
  mood?: MatchMood | 'typing' | 'ready' | 'error';
  cool?: boolean;
}) {
  const sad = mood === 'wicket' || mood === 'error';
  const hype = mood === 'six' || mood === 'four' || mood === 'ready';

  return (
    <svg
      viewBox="0 0 120 140"
      className={`lynx-svg lynx-mood-${mood}`}
      role="img"
      aria-label="Animated yellow lynx cricket fan mascot"
    >
      <defs>
        <linearGradient id="lx-fur" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF04D" />
          <stop offset="100%" stopColor="#F5C400" />
        </linearGradient>
        <linearGradient id="lx-shorts" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#7C5CE6" />
        </linearGradient>
      </defs>

      <ellipse cx="60" cy="133" rx="34" ry="5" fill="#0F4D3A" opacity="0.28" />

      {/* Legs & teal/pink retro sneakers */}
      <rect x="44" y="106" width="10" height="18" rx="4" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.2" />
      <rect x="66" y="106" width="10" height="18" rx="4" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.2" />
      {/* Left sneaker */}
      <g transform="translate(32 118)">
        <path d="M0 10 Q2 2 14 2 L24 4 Q28 7 28 13 L4 14 Q0 14 0 10 Z" fill="#6EE7E0" stroke="#0D0F12" strokeWidth="2" />
        <path d="M10 3 L18 11" stroke="#F472B6" strokeWidth="4" />
        <path d="M1 12 L27 12" stroke="#FEF08A" strokeWidth="2.5" />
      </g>
      {/* Right sneaker */}
      <g transform="translate(62 118)">
        <path d="M0 10 Q2 2 14 2 L24 4 Q28 7 28 13 L4 14 Q0 14 0 10 Z" fill="#6EE7E0" stroke="#0D0F12" strokeWidth="2" />
        <path d="M10 3 L18 11" stroke="#F472B6" strokeWidth="4" />
        <path d="M1 12 L27 12" stroke="#FEF08A" strokeWidth="2.5" />
      </g>

      {/* Purple shorts */}
      <path d="M40 94 L80 94 L82 112 L62 112 L60 104 L58 112 L38 112 Z" fill="url(#lx-shorts)" stroke="#0D0F12" strokeWidth="2.2" strokeLinejoin="round" />

      {/* White boxy t-shirt */}
      <path d="M36 68 L84 68 L86 98 L34 98 Z" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2.4" strokeLinejoin="round" />
      {cool && <path d="M74 68 L42 96" stroke="#0D0F12" strokeWidth="3" />}
      {cool && <rect x="40" y="84" width="22" height="18" rx="4" fill="url(#lx-shorts)" stroke="#0D0F12" strokeWidth="2" />}

      {/* Arms — thumbs up / cheering / umpire wide / sad drop */}
      <g className={hype ? 'lx-arm-cheer' : mood === 'extra' ? 'lx-arm-umpire' : sad ? 'lx-arm-sad' : ''}>
        <path d="M36 74 L18 82 L22 92 L38 84 Z" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx="18" cy="86" r="8" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2.2" />
      </g>
      <g className={hype ? 'lx-arm-cheer-r' : mood === 'extra' ? 'lx-arm-umpire-r' : sad ? 'lx-arm-sad' : ''}>
        <path d="M84 74 L102 64 L106 74 L86 84 Z" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx="104" cy="68" r="8.5" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2.2" />
        {!sad && <path d="M102 62 L102 52 Q102 48 106 48 Q109 48 109 53 L109 62 Z" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2" />}
      </g>

      {/* Lynx Head with tufted ears & cheek fluff */}
      <g className={sad ? 'lx-head-sad' : hype ? 'lx-head-hype' : 'lx-head-idle'}>
        {/* Left & Right Ear + black lynx tufts */}
        <path d="M38 40 L30 12 L52 30 Z" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M38 35 L34 18 L48 31 Z" fill="#F9A8D4" />
        <path d="M30 12 L24 6 M30 12 L32 3" stroke="#0D0F12" strokeWidth="3" strokeLinecap="round" />

        <path d="M82 40 L90 12 L68 30 Z" fill="url(#lx-fur)" stroke="#0D0F12" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M82 35 L86 18 L72 31 Z" fill="#F9A8D4" />
        <path d="M90 12 L96 6 M90 12 L88 3" stroke="#0D0F12" strokeWidth="3" strokeLinecap="round" />

        {/* Cheek fluff & head */}
        <path
          d="M26 52 L34 46 Q42 26 60 26 Q78 26 86 46 L94 52 L85 60 L90 66 L74 70 Q60 76 46 70 L30 66 L35 60 Z"
          fill="url(#lx-fur)"
          stroke="#0D0F12"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* White muzzle */}
        <ellipse cx="60" cy="59" rx="18" ry="12" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="1.8" />
        <ellipse cx="60" cy="54" rx="5.5" ry="3.8" fill="#0D0F12" />

        {/* Eyes or Cool Sunglasses */}
        {cool ? (
          <g>
            <path d="M38 41 L58 43 L54 54 L41 52 Z" fill="#0D0F12" stroke="#FFFFFF" strokeWidth="2.2" />
            <path d="M62 43 L82 41 L79 52 L66 54 Z" fill="#0D0F12" stroke="#FFFFFF" strokeWidth="2.2" />
            <line x1="58" y1="45" x2="62" y2="45" stroke="#FFFFFF" strokeWidth="2.5" />
          </g>
        ) : (
          <g>
            <ellipse cx="50" cy="44" rx="5.5" ry="7.2" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2" />
            <ellipse cx="70" cy="44" rx="5.5" ry="7.2" fill="#FFFFFF" stroke="#0D0F12" strokeWidth="2" />
            <ellipse cx="51" cy="45" rx="3.4" ry="4.4" fill="#0D0F12" />
            <ellipse cx="71" cy="45" rx="3.4" ry="4.4" fill="#0D0F12" />
            <circle cx="52.2" cy="42.8" r="1.4" fill="#FFFFFF" />
            <circle cx="72.2" cy="42.8" r="1.4" fill="#FFFFFF" />
          </g>
        )}

        {/* Mouth */}
        {sad ? (
          <path d="M51 66 Q60 59 69 66" fill="none" stroke="#0D0F12" strokeWidth="2.3" strokeLinecap="round" />
        ) : (
          <path d="M50 61 Q60 72 70 61 Z" fill="#0D0F12" />
        )}
        {!sad && <path d="M55 66 Q60 70 65 66" fill="#F472B6" />}

        {/* Optional purple beanie */}
        {cool && (
          <path d="M40 31 Q60 12 80 31 Z" fill="url(#lx-shorts)" stroke="#0D0F12" strokeWidth="2.2" />
        )}
      </g>
    </svg>
  );
}

/**
 * Live Match Reaction Stage:
 * Shows our animated 3D cricket squad physically acting out EVERY delivery in real time!
 * - SIX: Big upward bat swing, ball skyrockets, Lynx cheers!
 * - FOUR: Crisp cover drive, ball races across turf!
 * - WICKET: Stumps shatter & fly, Captain looks sad, Lynx dismayed!
 * - DOT / RUN / WIDE-NB: Ready stance, quick jog, or umpire arms!
 */
export function MatchReactions({ latestBall }: Props) {
  const { mood, caption } = deriveMatchMood(latestBall);
  const animKey = latestBall ? latestBall.seq : 0;

  return (
    <section
      className={`reaction-stage reaction-${mood}`}
      aria-label="Live animated match reactions"
    >
      <div className="reaction-head">
        <span className={`status-tag-inline ${mood === 'wicket' ? 'offline-tag' : mood === 'six' || mood === 'four' ? 'upcoming-tag' : ''}`}>
          {mood === 'six'
            ? 'MAXIMUM 6!'
            : mood === 'four'
              ? 'BOUNDARY 4!'
              : mood === 'wicket'
                ? 'WICKET!'
                : mood === 'extra'
                  ? 'EXTRA!'
                  : mood === 'run'
                    ? 'RUNNING!'
                    : 'LIVE SQUAD'}
        </span>
        <span className="reaction-caption">{caption}</span>
      </div>

      <div key={animKey} className="reaction-arena">
        {/* Yellow Lynx reacting on the left */}
        <div className="arena-lynx">
          <LynxMascot mood={mood} cool={mood === 'six' || mood === 'four'} />
        </div>

        {/* Center Pitch Strip: Batter + Bat + Stumps + Ball Trajectory */}
        <svg viewBox="0 0 220 110" className="arena-pitch" aria-hidden="true">
          {/* Pitch turf base */}
          <rect x="6" y="92" width="208" height="12" rx="4" fill="#0F4D3A" opacity="0.22" />
          <line x1="16" y1="95" x2="204" y2="95" stroke="#0F4D3A" strokeWidth="2.5" strokeDasharray="6 6" />

          {/* Wooden Stumps (fly apart on WICKET!) */}
          <g transform="translate(36 52)" className={mood === 'wicket' ? 'stumps-hit' : ''}>
            <rect x="0" y="0" width="5" height="44" rx="2" fill="#E8BE84" stroke="#171A18" strokeWidth="1.8" />
            <rect x="9" y="0" width="5" height="44" rx="2" fill="#E8BE84" stroke="#171A18" strokeWidth="1.8" />
            <rect x="18" y="0" width="5" height="44" rx="2" fill="#E8BE84" stroke="#171A18" strokeWidth="1.8" />
            <rect x="-2" y="-4" width="13" height="4" rx="1.5" fill="#F2B705" stroke="#171A18" strokeWidth="1.2" className="bail-l" />
            <rect x="12" y="-4" width="13" height="4" rx="1.5" fill="#F2B705" stroke="#171A18" strokeWidth="1.2" className="bail-r" />
          </g>

          {/* Batter stick/chibi figure swinging bat based on live ball outcome */}
          <g transform="translate(96 20)" className={`batter-rig batter-${mood}`}>
            {/* Head */}
            <circle cx="16" cy="14" r="11" fill="#FFD1A9" stroke="#171A18" strokeWidth="2.4" />
            <path d="M4 12 Q16 -2 28 12 Z" fill="#261711" />
            {/* Eyes change expression on wicket vs happy */}
            {mood === 'wicket' ? (
              <g stroke="#171A18" strokeWidth="1.8" strokeLinecap="round">
                <path d="M10 12 L14 16 M14 12 L10 16" />
                <path d="M18 12 L22 16 M22 12 L18 16" />
                <path d="M12 21 Q16 17 20 21" fill="none" />
              </g>
            ) : (
              <g>
                <circle cx="12" cy="14" r="1.8" fill="#171A18" />
                <circle cx="20" cy="14" r="1.8" fill="#171A18" />
                <path d="M11 19 Q16 24 21 19" fill="none" stroke="#171A18" strokeWidth="1.8" strokeLinecap="round" />
              </g>
            )}
            {/* Hoodie body */}
            <path d="M4 26 L28 26 L30 56 L2 56 Z" fill="#171C24" stroke="#06080B" strokeWidth="2.2" />
            {/* Legs */}
            <rect x="6" y="56" width="8" height="20" rx="3" fill="#171C24" stroke="#06080B" strokeWidth="2" />
            <rect x="18" y="56" width="8" height="20" rx="3" fill="#171C24" stroke="#06080B" strokeWidth="2" />

            {/* Cricket Bat arm — swings high on 6, drives on 4, drops on W! */}
            <g transform="translate(22 36)" className={`bat-pivot bat-${mood}`}>
              <rect x="-2" y="-4" width="6" height="16" rx="2" fill="#1C222B" stroke="#06080B" strokeWidth="1.6" />
              <path d="M-5 12 L7 12 L8 42 Q8 45 1 45 Q-6 45 -6 42 Z" fill="#F2CFA0" stroke="#06080B" strokeWidth="2" />
            </g>
          </g>

          {/* Animated Red Cricket Ball */}
          <circle
            cx="132"
            cy="68"
            r="6.5"
            fill="#D91627"
            stroke="#171A18"
            strokeWidth="1.5"
            className={`live-ball ball-${mood}`}
          />

          {/* Big Impact Stamp on 4 / 6 / W */}
          {(mood === 'six' || mood === 'four' || mood === 'wicket') && (
            <text
              x="178"
              y="38"
              textAnchor="middle"
              className={`impact-text impact-${mood}`}
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontSize="26"
            >
              {mood === 'six' ? 'SIX!' : mood === 'four' ? 'FOUR!' : 'OUT!'}
            </text>
          )}
        </svg>
      </div>
    </section>
  );
}
