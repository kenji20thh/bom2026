"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import Skeleton from "@/components/ui/Skeleton";
import {
  ApiError,
  createTacticalObservation,
  deleteTacticalObservation,
  getDays,
  getDayTeams,
  getRooms,
  getTacticalObservations,
  getTournament,
  updateTacticalObservation,
} from "@/lib/api";
import { clearSession, isAdmin } from "@/lib/auth";
import type {
  DayTeam,
  HoldingSubType,
  MovingSubType,
  Room,
  SubmitTacticalObservation,
  TacticalObservation,
  TacticalType,
  Team,
  TournamentDay,
  ZoneSide,
} from "@/types";
import DayRoomPicker from "./DayRoomPicker";

/* The 4 main types and their options. Nothing else is offered. */
const TYPES: { id: TacticalType; label: string; hint: string }[] = [
  { id: "holding", label: "Holding position", hint: "The team is holding a position." },
  { id: "moving", label: "Moving", hint: "The team is on the move. Record how far it is from the zone." },
  {
    id: "recuperating",
    label: "Recuperating",
    hint: "The team died and is looting again from zero.",
  },
  { id: "eliminated", label: "Eliminated", hint: "The team is out of the game." },
];

const HOLDING: { id: HoldingSubType; label: string }[] = [
  { id: "very_middle", label: "Very middle" },
  { id: "mid", label: "Mid" },
  { id: "edge", label: "Edge" },
  { id: "outside_zone", label: "Outside the zone" },
];

const MOVING: { id: MovingSubType; label: string }[] = [
  { id: "rotating", label: "Rotating" },
  { id: "direct", label: "Direct" },
  { id: "recuperating", label: "Recuperating" },
];

const ZONE: { id: ZoneSide; label: string }[] = [
  { id: "inside", label: "Inside the zone" },
  { id: "outside", label: "Outside the zone" },
];

const typeLabel = (t: TacticalType) => TYPES.find((x) => x.id === t)?.label ?? t;

function describe(o: TacticalObservation): string {
  const km = o.distance_km !== null ? ` · ${o.distance_km} km` : "";
  if (o.type === "holding") {
    return `${HOLDING.find((x) => x.id === o.sub_type)?.label ?? o.sub_type}${km}`;
  }
  if (o.type === "moving") {
    return `${MOVING.find((x) => x.id === o.sub_type)?.label ?? o.sub_type}${km} from the zone`;
  }
  if (o.type === "eliminated") return "Out of the game";
  return `${ZONE.find((x) => x.id === o.zone_side)?.label ?? o.zone_side}${km}${o.distance_km !== null ? " from the zone" : ""}`;
}

interface Form {
  teamId: string;
  type: TacticalType;
  holding: HoldingSubType | "";
  moving: MovingSubType | "";
  zone: ZoneSide | "";
  distance: string;
}
const emptyForm: Form = { teamId: "", type: "holding", holding: "", moving: "", zone: "", distance: "" };

/** Is a distance needed for the current choice? */
function needsDistance(f: Form): boolean {
  if (f.type === "holding") return f.holding === "outside_zone";
  if (f.type === "moving") return true;
  if (f.type === "eliminated") return false;
  return f.zone === "outside";
}

/** Distance must be > 0 when the team is outside the zone, and >= 0 when moving. */
function formError(f: Form): string | null {
  if (!f.teamId) return "Pick a team";
  if (f.type === "holding" && !f.holding) return "Pick the holding position";
  if (f.type === "moving" && !f.moving) return "Pick the movement";
  if (f.type === "recuperating" && !f.zone) return "Pick inside or outside the zone";
  if (needsDistance(f)) {
    if (f.distance.trim() === "") return "Distance in KM is required";
    const n = Number(f.distance);
    if (!Number.isFinite(n) || n < 0) return "Distance must be 0 or more";
    const outside = f.type === "holding" || f.type === "recuperating";
    if (outside && n <= 0) return "Distance must be greater than 0 when outside the zone";
  }
  return null;
}

function toPayload(f: Form): SubmitTacticalObservation {
  const base = { team_id: Number(f.teamId), type: f.type };
  if (f.type === "eliminated") return base;
  if (f.type === "holding") {
    return {
      ...base,
      sub_type: f.holding as HoldingSubType,
      ...(f.holding === "outside_zone" ? { distance_km: Number(f.distance) } : {}),
    };
  }
  if (f.type === "moving") {
    return { ...base, sub_type: f.moving as MovingSubType, distance_km: Number(f.distance) };
  }
  return {
    ...base,
    zone_side: f.zone as ZoneSide,
    ...(f.zone === "outside" ? { distance_km: Number(f.distance) } : {}),
  };
}

function toForm(o: TacticalObservation): Form {
  return {
    teamId: String(o.team_id),
    type: o.type,
    holding: o.type === "holding" ? ((o.sub_type as HoldingSubType) ?? "") : "",
    moving: o.type === "moving" ? ((o.sub_type as MovingSubType) ?? "") : "",
    zone: o.type === "recuperating" ? (o.zone_side ?? "") : "",
    distance: o.distance_km !== null ? String(o.distance_km) : "",
  };
}

const field =
  "chamfer-sm w-full border border-bone/20 bg-char px-3 py-3 font-display text-lg font-bold uppercase text-bone focus:border-ember focus:outline-none";
const labelCls = "mb-1 block font-stat text-[10px] uppercase tracking-widest text-ash";

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T | "";
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`chamfer-sm border px-4 py-2 font-display text-lg font-bold uppercase tracking-wider transition-colors ${
              value === o.id
                ? "border-amber bg-amber text-char"
                : "border-bone/25 text-bone/70 hover:border-amber hover:text-amber"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export default function TacticalPanel() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [days, setDays] = useState<TournamentDay[]>([]);
  const [dayId, setDayId] = useState(0);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [dayTeams, setDayTeams] = useState<DayTeam[]>([]);
  const [session, setSession] = useState(1);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [observations, setObservations] = useState<TacticalObservation[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filterTeam, setFilterTeam] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        clearSession();
        router.replace("/admin/login");
        return;
      }
      const text =
        e instanceof ApiError && e.status === 429
          ? "Too many requests. Wait a moment and retry."
          : e instanceof Error
            ? e.message
            : "Something went wrong";
      setNotice({ tone: "err", text });
    },
    [router],
  );

  // auth guard + days
  useEffect(() => {
    if (!isAdmin()) {
      router.replace("/admin/login");
      return;
    }
    setReady(true);
    getTournament("ffws-2026")
      .then((t) => getDays(t.id))
      .then((d) => {
        setDays(d);
        setDayId(d[0]?.id ?? 0);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => setLoading(false));
  }, [router]);

  // day change: its rooms and teams
  useEffect(() => {
    if (!dayId) return;
    let cancelled = false;
    Promise.all([getRooms(dayId), getDayTeams(dayId)])
      .then(([r, dt]) => {
        if (cancelled) return;
        const live = r.find((x) => x.status === "live");
        const first = live
          ? (live.session ?? 1)
          : Math.min(...(dt.length ? dt.map((x) => x.session ?? 1) : [1]));
        setRooms(r);
        setDayTeams(dt);
        setSession(first);
        setRoomId(
          (r.find((x) => (x.session ?? 1) === first && x.status === "live") ??
            r.find((x) => (x.session ?? 1) === first))?.id ?? null,
        );
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [dayId, fail]);

  const sessions = useMemo(
    () =>
      Array.from(
        new Set(dayTeams.map((t) => t.session ?? 1).concat(rooms.map((r) => r.session ?? 1))),
      ).sort((a, b) => a - b),
    [dayTeams, rooms],
  );
  const sessionRooms = useMemo(() => rooms.filter((r) => (r.session ?? 1) === session), [rooms, session]);
  const sessionTeams: Team[] = useMemo(
    () => dayTeams.filter((t) => (t.session ?? 1) === session).map((t) => t.team),
    [dayTeams, session],
  );
  const teamById = useMemo(() => new Map(dayTeams.map((t) => [t.team_id, t.team])), [dayTeams]);
  const nameOf = (id: number) => teamById.get(id)?.name ?? `Team ${id}`;

  function changeSession(s: number) {
    setSession(s);
    const inSession = rooms.filter((r) => (r.session ?? 1) === s);
    setRoomId((inSession.find((r) => r.status === "live") ?? inSession[0])?.id ?? null);
  }

  // room change: load its observations and reset the form
  useEffect(() => {
    setNotice(null);
    setObservations([]);
    setForm(emptyForm);
    setEditingId(null);
    setFilterTeam("");
    if (!roomId) return;
    let cancelled = false;
    getTacticalObservations(roomId)
      .then((o) => !cancelled && setObservations(o))
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [roomId, fail]);

  function reset() {
    setForm(emptyForm);
    setEditingId(null);
  }

  // Changing the type clears the fields that belong to the other types.
  function setType(type: TacticalType) {
    setForm({ ...form, type, holding: "", moving: "", zone: "", distance: "" });
  }

  async function save() {
    if (!roomId || formError(form)) return;
    setBusy(true);
    try {
      if (editingId) {
        const updated = await updateTacticalObservation(editingId, toPayload(form));
        setObservations((all) => all.map((o) => (o.id === updated.id ? updated : o)));
        setNotice({ tone: "ok", text: "Observation updated" });
        reset();
      } else {
        const created = await createTacticalObservation(roomId, toPayload(form));
        setObservations((all) => [...all, created]);
        setNotice({ tone: "ok", text: "Observation saved" });
        // Keep the team so the next position of the same team is quick to enter.
        setForm({ ...emptyForm, teamId: form.teamId });
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove(o: TacticalObservation) {
    if (!window.confirm(`Delete this observation of ${nameOf(o.team_id)}?`)) return;
    setBusy(true);
    try {
      await deleteTacticalObservation(o.id);
      setObservations((all) => all.filter((x) => x.id !== o.id));
      if (editingId === o.id) reset();
      setNotice({ tone: "ok", text: "Observation deleted" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return null;
  if (error) return <ErrorState message={error} />;
  if (loading) return <Skeleton className="h-40" />;
  if (days.length === 0) return <EmptyState title="No days yet" hint="Create tournament days first." />;

  const err = formError(form);
  const shown = (filterTeam ? observations.filter((o) => String(o.team_id) === filterTeam) : observations)
    .slice()
    .reverse(); // newest first

  return (
    <div className="space-y-6">
      <DayRoomPicker
        days={days}
        rooms={sessionRooms}
        dayId={dayId}
        roomId={roomId}
        sessions={sessions}
        session={session}
        onSession={changeSession}
        onDay={setDayId}
        onRoom={setRoomId}
      />

      <p className="border-l-2 border-amber pl-3 text-sm text-bone/70">
        Track the <b>mid game position</b> of each team: holding a position, moving, recuperating, or eliminated.
        Every observation is saved with the team, the room and the time it was recorded.
      </p>

      <p
        aria-live="polite"
        className={`min-h-5 font-stat text-xs ${notice?.tone === "ok" ? "text-amber" : "text-danger"}`}
      >
        {notice?.text}
      </p>

      {!roomId ? (
        <EmptyState title="No room selected" hint="Create a room for this session first." />
      ) : sessionTeams.length === 0 ? (
        <EmptyState title="No teams assigned to this session" />
      ) : (
        <>
          <div
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") {
                e.preventDefault();
                save();
              }
            }}
            className={`chamfer space-y-4 border bg-char-2 p-4 ${editingId ? "border-amber/60" : "border-bone/10"}`}
          >
            <p className="font-display text-2xl font-extrabold uppercase leading-none">
              {editingId ? "Edit observation" : "Add an observation"}
            </p>

            <div>
              <label htmlFor="tac-team" className={labelCls}>Team</label>
              <select
                id="tac-team"
                className={field}
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
              >
                <option value="">Select team</option>
                {sessionTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            <div role="radiogroup" aria-label="Position type" className="flex flex-wrap gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={form.type === t.id}
                  title={t.hint}
                  onClick={() => setType(t.id)}
                  className={`chamfer-sm border px-4 py-2 font-display text-lg font-bold uppercase tracking-wider transition-colors ${
                    form.type === t.id
                      ? "border-ember bg-ember text-char"
                      : "border-bone/25 text-bone/70 hover:border-ember hover:text-ember"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-ash">{TYPES.find((t) => t.id === form.type)?.hint}</p>

            {form.type === "holding" && (
              <Choice
                label="Holding position"
                options={HOLDING}
                value={form.holding}
                onChange={(v) => setForm({ ...form, holding: v, distance: v === "outside_zone" ? form.distance : "" })}
              />
            )}
            {form.type === "moving" && (
              <Choice
                label="Movement"
                options={MOVING}
                value={form.moving}
                onChange={(v) => setForm({ ...form, moving: v })}
              />
            )}
            {form.type === "recuperating" && (
              <Choice
                label="Zone"
                options={ZONE}
                value={form.zone}
                onChange={(v) => setForm({ ...form, zone: v, distance: v === "outside" ? form.distance : "" })}
              />
            )}

            {needsDistance(form) && (
              <div className="max-w-xs">
                <label htmlFor="tac-km" className={labelCls}>
                  {form.type === "moving" ? "Distance from the zone (KM)" : "Distance outside the zone (KM)"}
                </label>
                <input
                  id="tac-km"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  className={field}
                  value={form.distance}
                  onChange={(e) => setForm({ ...form, distance: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" disabled={!!err || busy} onClick={save}>
                {editingId ? "Update observation" : "Save observation"}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" onClick={reset}>
                  Cancel
                </Button>
              )}
              {err && form.teamId && <span className="font-stat text-xs text-ash">{err}</span>}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p className="font-stat text-[11px] uppercase tracking-[0.3em] text-ember">
                Observations in this room · {shown.length}
              </p>
              <div>
                <label htmlFor="tac-filter" className={labelCls}>Filter by team</label>
                <select
                  id="tac-filter"
                  className={field}
                  value={filterTeam}
                  onChange={(e) => setFilterTeam(e.target.value)}
                >
                  <option value="">All teams</option>
                  {sessionTeams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {shown.length === 0 ? (
              <EmptyState title="No observations yet" hint="Observations you save show up here." />
            ) : (
              shown.map((o) => (
                <div
                  key={o.id}
                  className={`chamfer flex flex-wrap items-center gap-3 border bg-char-2 px-4 py-3 ${
                    editingId === o.id ? "border-amber/60" : "border-bone/10"
                  }`}
                >
                  <span className="chamfer-sm border border-bone/25 px-2 py-1 font-stat text-[10px] uppercase tracking-widest text-bone/80">
                    {typeLabel(o.type)}
                  </span>
                  <p className="min-w-0 flex-1 font-display text-xl font-extrabold uppercase leading-tight">
                    <span className="text-amber">{nameOf(o.team_id)}</span>
                    <span className="px-2 text-ash">·</span>
                    <span className="text-bone/80">{describe(o)}</span>
                  </p>
                  <time dateTime={o.created_at} className="font-stat text-xs uppercase tracking-widest text-ash">
                    {fmtTime(o.created_at)}
                  </time>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="!px-4 !py-1 !text-base"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(o.id);
                        setForm(toForm(o));
                        setNotice(null);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="!px-4 !py-1 !text-base"
                      disabled={busy}
                      onClick={() => remove(o)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
