import { useState } from 'react';
import { Compass, Minimize2 } from 'lucide-react';
import type { IslandRadarSnapshot } from '../babylon/islandScenes';

interface IslandMinimapProps {
  snapshot: IslandRadarSnapshot | null;
  completedKinds: string[];
  isEnglishIsland: boolean;
  hidden?: boolean;
}

const TRACKABLE_BUILDING_KINDS = [
  'police',
  'fire',
  'hospital',
  'uks',
  'pmr',
  'pramuka',
  'market',
  'english_village',
  'library',
  'habit',
  'math',
  'fishing',
  'boat_race',
  'kite',
  'marble',
  'tall_building',
  'lighthouse',
  'trash_bin',
  'maze_start',
];

export function IslandMinimap({
  snapshot,
  completedKinds,
  isEnglishIsland,
  hidden = false,
}: IslandMinimapProps) {
  const [collapsed, setCollapsed] = useState(true);

  if (!snapshot || hidden) return null;

  const completedSet = new Set(completedKinds);
  const trackableCount = snapshot.buildings.filter((b) =>
    TRACKABLE_BUILDING_KINDS.includes(b.kind),
  ).length;
  const doneCount = snapshot.buildings.filter(
    (b) =>
      TRACKABLE_BUILDING_KINDS.includes(b.kind) &&
      (completedSet.has(b.kind) ||
        (b.kind === 'maze_start' && completedSet.has('maze_finish'))),
  ).length;

  const tgFloor =
    snapshot.tuanGuru && snapshot.tuanGuru.y >= 11.5
      ? 5
      : snapshot.tuanGuru && snapshot.tuanGuru.y >= 8.2
        ? 4
        : snapshot.tuanGuru && snapshot.tuanGuru.y >= 5.0
          ? 3
          : snapshot.tuanGuru && snapshot.tuanGuru.y >= 2.0
            ? 2
            : 1;

  const tgDist = snapshot.tuanGuru
    ? Math.round(
        Math.hypot(
          snapshot.tuanGuru.x - snapshot.player.x,
          snapshot.tuanGuru.z - snapshot.player.z,
        ),
      )
    : null;

  // Map world coordinates (-R..+R) into SVG (0..120), flip Z so North (+Z) is top
  const maxR = Math.max(66, snapshot.islandRadius + 5);
  const toSvg = (wx: number, wz: number) => ({
    x: 60 + (wx / maxR) * 53,
    y: 60 - (wz / maxR) * 53,
  });

  const innerRoadRadiusSvg = (13.0 / maxR) * 53;
  const roadRadiusSvg = (64.0 / maxR) * 53;
  const islandRadiusSvg = (snapshot.islandRadius / maxR) * 53;
  const playerPt = toSvg(snapshot.player.x, snapshot.player.z);
  const playerDeg = (snapshot.player.ry * 180) / Math.PI;
  const tgPt = snapshot.tuanGuru ? toSvg(snapshot.tuanGuru.x, snapshot.tuanGuru.z) : null;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="pointer-events-auto fixed top-13 sm:top-15 right-2 sm:right-3 z-20 flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-lg backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        title={isEnglishIsland ? 'Open Island Radar' : 'Klik untuk Lihat Radar Pulau'}
      >
        <Compass className="h-3.5 w-3.5 text-yellow-300" />
        <span className="tabular-nums">
          {isEnglishIsland ? 'Radar' : 'Radar'} · {doneCount}/{trackableCount} ✓
        </span>
      </button>
    );
  }

  return (
    <div className="pointer-events-auto fixed top-13 sm:top-15 right-2 sm:right-3 z-20 w-[152px] sm:w-[170px] rounded-2xl border border-white/20 bg-slate-900/90 p-2 sm:p-2.5 text-white shadow-2xl backdrop-blur-md">
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wide text-slate-200">
          <Compass className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
          <span>{isEnglishIsland ? 'ISLAND RADAR' : 'RADAR PULAU'}</span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label={isEnglishIsland ? 'Minimize Radar' : 'Kecilkan Radar'}
          title={isEnglishIsland ? 'Minimize Radar' : 'Kecilkan Radar'}
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="relative mx-auto h-[112px] w-[112px] sm:h-[132px] sm:w-[132px] overflow-hidden rounded-full border border-sky-400/35 bg-sky-950/90">
        <svg viewBox="0 0 120 120" className="h-full w-full">
          {/* Island Beach & Grass */}
          <circle cx="60" cy="60" r={islandRadiusSvg} fill="#FEF3C7" fillOpacity="0.22" />
          <circle cx="60" cy="60" r={islandRadiusSvg * 0.91} fill="#10B981" fillOpacity="0.28" />

          {/* Outer & Inner Ring Roads + Central 4-Tier Fountain */}
          <circle
            cx="60"
            cy="60"
            r={roadRadiusSvg}
            fill="none"
            stroke="#94A3B8"
            strokeWidth="2.8"
            strokeOpacity="0.58"
          />
          <circle
            cx="60"
            cy="60"
            r={innerRoadRadiusSvg}
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="1.9"
            strokeOpacity="0.72"
          />
          <circle cx="60" cy="60" r="2.2" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="0.6" />

          {/* Compass N marker */}
          <text
            x="60"
            y="8.5"
            textAnchor="middle"
            fill="#93C5FD"
            fontSize="6.5"
            fontWeight="700"
          >
            N
          </text>

          {/* Portals */}
          {snapshot.portals.map((p) => {
            const pt = toSvg(p.x, p.z);
            return (
              <polygon
                key={p.id}
                points={`${pt.x},${pt.y - 3} ${pt.x + 3},${pt.y} ${pt.x},${pt.y + 3} ${pt.x - 3},${pt.y}`}
                fill="#A855F7"
                stroke="#F5D0FE"
                strokeWidth="0.7"
              >
                <title>{p.label}</title>
              </polygon>
            );
          })}

          {/* Parked Vehicles */}
          {snapshot.vehicles.map((v) => {
            const pt = toSvg(v.x, v.z);
            return (
              <rect
                key={v.id}
                x={pt.x - 1.9}
                y={pt.y - 1.9}
                width="3.8"
                height="3.8"
                rx="0.9"
                fill="#38BDF8"
                stroke="#0F172A"
                strokeWidth="0.6"
              >
                <title>{v.label}</title>
              </rect>
            );
          })}

          {/* Buildings, Lighthouse & Stations */}
          {snapshot.buildings.map((b) => {
            const pt = toSvg(b.x, b.z);
            if (b.kind === 'lighthouse') {
              const lhDone = completedSet.has('lighthouse');
              return (
                <g key={b.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4.8"
                    fill={lhDone ? '#10B981' : '#FDE047'}
                    fillOpacity="0.32"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="3.1"
                    fill={lhDone ? '#10B981' : '#EF4444'}
                    stroke="#FEF3C7"
                    strokeWidth="0.9"
                  >
                    <title>
                      {b.label} {lhDone ? '(✓)' : ''}
                    </title>
                  </circle>
                  {lhDone ? (
                    <path
                      d={`M ${pt.x - 1.3} ${pt.y + 0.1} L ${pt.x - 0.3} ${pt.y + 1.2} L ${pt.x + 1.5} ${pt.y - 1.1}`}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="0.95"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <circle cx={pt.x} cy={pt.y} r="1.15" fill="#FEF08A" />
                  )}
                </g>
              );
            }
            if (b.kind === 'education_office') {
              return (
                <g key={b.id}>
                  <rect
                    x={pt.x - 2.4}
                    y={pt.y - 2.4}
                    width="4.8"
                    height="4.8"
                    rx="1.1"
                    fill="#0F766E"
                    stroke="#FEF08A"
                    strokeWidth="0.8"
                  >
                    <title>{b.label}</title>
                  </rect>
                </g>
              );
            }
            const isDone =
              completedSet.has(b.kind) ||
              (b.kind === 'maze_start' && completedSet.has('maze_finish'));
            return (
              <g key={b.id}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isDone ? 3.1 : 2.5}
                  fill={isDone ? '#10B981' : '#F8FAFC'}
                  stroke={isDone ? '#ECFDF5' : '#0F172A'}
                  strokeWidth="0.75"
                >
                  <title>
                    {b.label} {isDone ? '(✓)' : ''}
                  </title>
                </circle>
                {isDone && (
                  <path
                    d={`M ${pt.x - 1.3} ${pt.y + 0.1} L ${pt.x - 0.3} ${pt.y + 1.2} L ${pt.x + 1.5} ${pt.y - 1.1}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="0.95"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })}

          {/* Tuan Guru Live Gold Star Beacon */}
          {tgPt && (
            <g>
              <circle cx={tgPt.x} cy={tgPt.y} r="5.5" fill="#FACC15" fillOpacity="0.28">
                <animate
                  attributeName="r"
                  values="4.2;6.8;4.2"
                  dur="1.8s"
                  repeatCount="indefinite"
                />
              </circle>
              <circle
                cx={tgPt.x}
                cy={tgPt.y}
                r="3.4"
                fill="#FACC15"
                stroke="#713F12"
                strokeWidth="0.8"
              />
              {tgFloor > 1 && (
                <text
                  x={tgPt.x + 4}
                  y={tgPt.y - 3}
                  fill="#FDE047"
                  fontSize="6"
                  fontWeight="800"
                >
                  L{tgFloor}
                </text>
              )}
            </g>
          )}

          {/* Player Heading Chevron */}
          <g transform={`translate(${playerPt.x}, ${playerPt.y}) rotate(${playerDeg})`}>
            <polygon
              points="0,-5 3.6,3.5 0,1.5 -3.6,3.5"
              fill="#F43F5E"
              stroke="#FFFFFF"
              strokeWidth="0.9"
            />
          </g>
        </svg>
      </div>

      {/* Concise Live Legend */}
      <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight text-slate-300">
        <div className="flex items-center justify-between font-bold tabular-nums">
          <span className="inline-flex items-center gap-1 text-yellow-300">
            <span className="h-2 w-2 rounded-full bg-yellow-400" />
            {isEnglishIsland ? 'Tutor' : 'Tuan Guru'}
            {tgFloor > 1 ? ` (L${tgFloor})` : ''}
          </span>
          <span>{tgDist !== null ? `${tgDist}m` : '—'}</span>
        </div>
        <div className="flex items-center justify-between font-bold tabular-nums">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            {isEnglishIsland ? 'Completed' : 'Gedung Selesai'}
          </span>
          <span>
            {doneCount}/{trackableCount} ✓
          </span>
        </div>
        <div className="flex items-center justify-between text-[9px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-sky-400" />
            {isEnglishIsland ? 'Vehicles' : 'Kendaraan'}
          </span>
          <span className="inline-flex items-center gap-1 text-red-300">
            <span className="h-2 w-2 rounded-full border border-amber-200 bg-red-500" />
            {isEnglishIsland ? 'Beacon' : 'Mercusuar'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rotate-45 bg-purple-400" />
            Portal
          </span>
        </div>
      </div>
    </div>
  );
}
