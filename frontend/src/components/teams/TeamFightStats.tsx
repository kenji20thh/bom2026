import type { FightRecord, TeamFightStats as TeamFightStatsData } from "@/types";

const KINDS: { key: keyof Omit<TeamFightStatsData, "total">; label: string; hint: string }[] = [
  { key: "landing", label: "Landing fights", hint: "Fighting another team at the drop" },
  { key: "defending", label: "Defensive fights", hint: "Holding a position while rushed" },
  { key: "attacking", label: "Attacking fights", hint: "Rushing a team that holds a position" },
  { key: "last_zone", label: "Last zone fights", hint: "4v4 with two teams left" },
];

function Card({ label, hint, record, big }: { label: string; hint?: string; record: FightRecord; big?: boolean }) {
  const has = record.played > 0;
  return (
    <div className="border-b border-r border-bone/10 px-5 py-6">
      <p className="font-stat text-[0.5625rem] uppercase tracking-widest text-ash">{label}</p>
      <p
        className={`mt-2 font-display font-black leading-none tabular-nums ${
          big ? "text-4xl text-ember" : "text-3xl text-bone/90"
        }`}
      >
        {has ? `${record.win_rate.toFixed(0)}%` : "—"}
      </p>
      <p className="mt-2 font-stat text-xs tabular-nums text-bone/80">
        {has ? `${record.wins}W · ${record.losses}L` : "No fights yet"}
      </p>
      {has && (
        <div className="mt-3 h-1 w-full bg-char-3" aria-hidden>
          <div className="h-full bg-ember" style={{ width: `${record.win_rate}%` }} />
        </div>
      )}
      {hint && <p className="mt-3 text-xs text-ash">{hint}</p>}
    </div>
  );
}

export default function TeamFightStats({ fights }: { fights?: TeamFightStatsData }) {
  if (!fights || fights.total.played === 0) {
    return (
      <p className="font-stat text-xs uppercase tracking-widest text-ash">No 4v4 fights recorded yet</p>
    );
  }
  return (
    <div className="grid grid-cols-1 border-l border-t border-bone/10 sm:grid-cols-2 lg:grid-cols-5">
      <Card label={`All fights · ${fights.total.played}`} record={fights.total} big />
      {KINDS.map((k) => (
        <Card key={k.key} label={`${k.label} · ${fights[k.key].played}`} hint={k.hint} record={fights[k.key]} />
      ))}
    </div>
  );
}
