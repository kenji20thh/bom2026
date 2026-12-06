import type { TacticalRecent, TacticalType, TeamTacticalStats as TacticalData } from "@/types";

const km = (n: number | null) => (n === null ? "—" : `${n.toFixed(2)} km`);
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

const TYPE_LABEL: Record<TacticalType, string> = {
  holding: "Holding position",
  moving: "Moving",
  recuperating: "Recuperating",
  eliminated: "Eliminated",
};

const SUB_LABEL: Record<string, string> = {
  very_middle: "Very middle",
  mid: "Mid",
  edge: "Edge",
  outside_zone: "Outside the zone",
  rotating: "Rotating",
  direct: "Direct",
  recuperating: "Recuperating",
  inside: "Inside the zone",
  outside: "Outside the zone",
};

function Row({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div>
      <div className="flex justify-between font-stat text-xs tabular-nums text-bone/80">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="mt-1 h-1 w-full bg-char-3" aria-hidden>
        <div className="h-full bg-ember" style={{ width: `${pct(value, total)}%` }} />
      </div>
    </div>
  );
}

function Card({
  label,
  count,
  total,
  rows,
  avgLabel,
  avg,
}: {
  label: string;
  count: number;
  total: number;
  rows: { label: string; value: number }[];
  avgLabel: string;
  avg: number | null;
}) {
  return (
    <div className="border-b border-r border-bone/10 px-5 py-6">
      <p className="font-stat text-[0.5625rem] uppercase tracking-widest text-ash">{label}</p>
      <p className="mt-2 font-display text-4xl font-black leading-none tabular-nums text-ember">
        {count > 0 ? `${pct(count, total)}%` : "—"}
      </p>
      <p className="mt-2 font-stat text-xs tabular-nums text-bone/80">
        {count} observation{count === 1 ? "" : "s"}
      </p>
      <div className="mt-4 space-y-3">
        {rows.map((r) => (
          <Row key={r.label} label={r.label} value={r.value} total={count} />
        ))}
      </div>
      <p className="mt-4 font-stat text-[0.5625rem] uppercase tracking-widest text-ash">
        {avgLabel}: <span className="text-bone/80">{km(avg)}</span>
      </p>
    </div>
  );
}

function describe(o: TacticalRecent): string {
  if (o.type === "eliminated") return "Out of the game";
  const sub = o.sub_type ? SUB_LABEL[o.sub_type] : o.zone_side ? SUB_LABEL[o.zone_side] : "";
  if (o.distance_km === null) return sub;
  return o.type === "holding" ? `${sub} · ${km(o.distance_km)}` : `${sub} · ${km(o.distance_km)} from the zone`;
}

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function TeamTacticalStats({ tactical }: { tactical?: TacticalData }) {
  if (!tactical || tactical.total === 0) {
    return (
      <p className="font-stat text-xs uppercase tracking-widest text-ash">
        No mid game positions recorded yet
      </p>
    );
  }
  const { holding, moving, recuperating, total } = tactical;
  const eliminated = tactical.eliminated ?? { count: 0 };
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 border-l border-t border-bone/10 md:grid-cols-2 xl:grid-cols-4">
        <Card
          label={`${TYPE_LABEL.holding} · ${holding.count}`}
          count={holding.count}
          total={total}
          rows={[
            { label: SUB_LABEL.very_middle, value: holding.very_middle },
            { label: SUB_LABEL.mid, value: holding.mid },
            { label: SUB_LABEL.edge, value: holding.edge },
            { label: SUB_LABEL.outside_zone, value: holding.outside_zone },
          ]}
          avgLabel="Avg distance outside"
          avg={holding.avg_outside_km}
        />
        <Card
          label={`${TYPE_LABEL.moving} · ${moving.count}`}
          count={moving.count}
          total={total}
          rows={[
            { label: SUB_LABEL.rotating, value: moving.rotating },
            { label: SUB_LABEL.direct, value: moving.direct },
            { label: SUB_LABEL.recuperating, value: moving.recuperating },
          ]}
          avgLabel="Avg distance from zone"
          avg={moving.avg_distance_km}
        />
        <Card
          label={`${TYPE_LABEL.recuperating} · ${recuperating.count}`}
          count={recuperating.count}
          total={total}
          rows={[
            { label: SUB_LABEL.inside, value: recuperating.inside },
            { label: SUB_LABEL.outside, value: recuperating.outside },
          ]}
          avgLabel="Avg distance outside"
          avg={recuperating.avg_outside_km}
        />
        <div className="border-b border-r border-bone/10 px-5 py-6">
          <p className="font-stat text-[0.5625rem] uppercase tracking-widest text-ash">
            {`${TYPE_LABEL.eliminated} · ${eliminated.count}`}
          </p>
          <p className="mt-2 font-display text-4xl font-black leading-none tabular-nums text-ember">
            {eliminated.count > 0 ? `${pct(eliminated.count, total)}%` : "—"}
          </p>
          <p className="mt-2 font-stat text-xs tabular-nums text-bone/80">
            {eliminated.count} observation{eliminated.count === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      <div>
        <h3 className="mb-4 font-stat text-[11px] uppercase tracking-[0.3em] text-ember">
          Latest observations · {total} total
        </h3>
        <ul className="divide-y divide-bone/10 border-y border-bone/10">
          {tactical.recent.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="chamfer-sm border border-bone/25 px-2 py-1 font-stat text-[10px] uppercase tracking-widest text-bone/80">
                {TYPE_LABEL[o.type]}
              </span>
              <span className="min-w-0 flex-1 font-display text-lg font-bold uppercase text-bone/90">
                {describe(o)}
              </span>
              <span className="font-stat text-xs uppercase tracking-widest text-ash">
                {o.day_name} · Room {o.room_number}
              </span>
              <time dateTime={o.created_at} className="font-stat text-xs tabular-nums text-ash">
                {fmtTime(o.created_at)}
              </time>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
