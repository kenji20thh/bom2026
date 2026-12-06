"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import Skeleton from "@/components/ui/Skeleton";
import {
  ApiError,
  createRoomFight,
  deleteRoomFight,
  getDays,
  getDayTeams,
  getRoomFights,
  getRooms,
  getTournament,
  updateRoomFight,
} from "@/lib/api";
import { clearSession, isAdmin } from "@/lib/auth";
import type { DayTeam, FightType, Room, RoomFight, SubmitFight, Team, TournamentDay } from "@/types";
import DayRoomPicker from "./DayRoomPicker";

const TYPES: { id: FightType; label: string; hint: string }[] = [
  { id: "landing", label: "Landing fight", hint: "Two teams fight when they first land on the map." },
  { id: "rush", label: "Attack / Defense", hint: "One team rushes a team that is holding a position." },
  { id: "last_zone", label: "Last zone fight", hint: "4v4 when only two teams remain." },
];

const typeLabel = (t: FightType) => TYPES.find((x) => x.id === t)?.label ?? t;

interface Form {
  type: FightType;
  /** For rush fights this slot is the ATTACKING team. */
  teamA: string;
  /** For rush fights this slot is the DEFENDING team. */
  teamB: string;
  winner: string;
}
const emptyForm: Form = { type: "landing", teamA: "", teamB: "", winner: "" };

const field =
  "chamfer-sm w-full border border-bone/20 bg-char px-3 py-3 font-display text-lg font-bold uppercase text-bone focus:border-ember focus:outline-none";
const labelCls = "mb-1 block font-stat text-[10px] uppercase tracking-widest text-ash";

function formError(f: Form): string | null {
  if (!f.teamA || !f.teamB) return "Pick both teams";
  if (f.teamA === f.teamB) return "A team cannot fight itself";
  if (!f.winner) return "Pick the winner";
  return null;
}

function toPayload(f: Form): SubmitFight {
  const a = Number(f.teamA);
  const b = Number(f.teamB);
  return {
    type: f.type,
    team_a_id: a,
    team_b_id: b,
    // In an Attack / Defense fight the first team is the attacker.
    attacker_team_id: f.type === "rush" ? a : null,
    winner_team_id: Number(f.winner),
  };
}

function toForm(fight: RoomFight): Form {
  // Put the attacker in the first slot so the form shows "attacking / defending" the right way.
  let a = fight.team_a_id;
  let b = fight.team_b_id;
  if (fight.type === "rush" && fight.attacker_team_id === b) [a, b] = [b, a];
  return { type: fight.type, teamA: String(a), teamB: String(b), winner: String(fight.winner_team_id) };
}

export default function FightsPanel() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [days, setDays] = useState<TournamentDay[]>([]);
  const [dayId, setDayId] = useState(0);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [dayTeams, setDayTeams] = useState<DayTeam[]>([]);
  const [session, setSession] = useState(1);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [fights, setFights] = useState<RoomFight[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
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

  // room change: load its fights and reset the form
  useEffect(() => {
    setNotice(null);
    setFights([]);
    setForm(emptyForm);
    setEditingId(null);
    if (!roomId) return;
    let cancelled = false;
    getRoomFights(roomId)
      .then((f) => !cancelled && setFights(f))
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [roomId, fail]);

  function reset() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function save() {
    if (!roomId || formError(form)) return;
    setBusy(true);
    try {
      if (editingId) {
        const updated = await updateRoomFight(editingId, toPayload(form));
        setFights((all) => all.map((f) => (f.id === updated.id ? updated : f)));
        setNotice({ tone: "ok", text: "Fight updated" });
        reset();
      } else {
        const created = await createRoomFight(roomId, toPayload(form));
        setFights((all) => [...all, created]);
        setNotice({ tone: "ok", text: "Fight added" });
        // Keep the type so several fights of the same kind can be entered quickly.
        setForm({ ...emptyForm, type: form.type });
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove(f: RoomFight) {
    if (!window.confirm(`Delete this fight (${nameOf(f.team_a_id)} vs ${nameOf(f.team_b_id)})?`)) return;
    setBusy(true);
    try {
      await deleteRoomFight(f.id);
      setFights((all) => all.filter((x) => x.id !== f.id));
      if (editingId === f.id) reset();
      setNotice({ tone: "ok", text: "Fight deleted" });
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

  const isRush = form.type === "rush";
  const err = formError(form);
  const teamOptions = (exclude: string) =>
    sessionTeams.filter((t) => String(t.id) !== exclude);
  const winnerTeams = [form.teamA, form.teamB].filter(Boolean);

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
        Log the 4v4 fights of a room: landing fights, attack / defense fights and last zone fights.
        For an <b>Attack / Defense</b> fight pick which team attacked and which defended, it counts for
        both teams automatically.
      </p>

      <p
        aria-live="polite"
        className={`min-h-5 font-stat text-xs ${notice?.tone === "ok" ? "text-amber" : "text-danger"}`}
      >
        {notice?.text}
      </p>

      {!roomId ? (
        <EmptyState title="No room selected" hint="Create a room for this session first." />
      ) : sessionTeams.length < 2 ? (
        <EmptyState title="Not enough teams in this session" />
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
              {editingId ? "Edit fight" : "Add a fight"}
            </p>

            <div role="radiogroup" aria-label="Fight type" className="flex flex-wrap gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={form.type === t.id}
                  title={t.hint}
                  onClick={() => setForm({ ...form, type: t.id })}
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="fight-a" className={labelCls}>
                  {isRush ? "Attacking team" : "Team A"}
                </label>
                <select
                  id="fight-a"
                  className={field}
                  value={form.teamA}
                  onChange={(e) =>
                    setForm({ ...form, teamA: e.target.value, winner: form.winner === form.teamA ? "" : form.winner })
                  }
                >
                  <option value="">Select team</option>
                  {teamOptions(form.teamB).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="fight-b" className={labelCls}>
                  {isRush ? "Defending team" : "Team B"}
                </label>
                <select
                  id="fight-b"
                  className={field}
                  value={form.teamB}
                  onChange={(e) =>
                    setForm({ ...form, teamB: e.target.value, winner: form.winner === form.teamB ? "" : form.winner })
                  }
                >
                  <option value="">Select team</option>
                  {teamOptions(form.teamA).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className={labelCls}>Winner</span>
              {winnerTeams.length < 2 ? (
                <p className="text-sm text-ash">Pick both teams first.</p>
              ) : (
                <div role="radiogroup" aria-label="Winner" className="flex flex-wrap gap-2">
                  {winnerTeams.map((id) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={form.winner === id}
                      onClick={() => setForm({ ...form, winner: id })}
                      className={`chamfer-sm border px-4 py-2 font-display text-lg font-bold uppercase tracking-wider transition-colors ${
                        form.winner === id
                          ? "border-amber bg-amber text-char"
                          : "border-bone/25 text-bone/70 hover:border-amber hover:text-amber"
                      }`}
                    >
                      {nameOf(Number(id))}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" disabled={!!err || busy} onClick={save}>
                {editingId ? "Update fight" : "Add fight"}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" onClick={reset}>
                  Cancel
                </Button>
              )}
              {err && (form.teamA || form.teamB || form.winner) && (
                <span className="font-stat text-xs text-ash">{err}</span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-stat text-[11px] uppercase tracking-[0.3em] text-ember">
              Fights in this room · {fights.length}
            </p>
            {fights.length === 0 ? (
              <EmptyState title="No fights yet" hint="Fights you add show up here." />
            ) : (
              fights.map((f) => {
                const attackerId = f.type === "rush" ? f.attacker_team_id : null;
                const defenderId =
                  f.type === "rush" ? (attackerId === f.team_a_id ? f.team_b_id : f.team_a_id) : null;
                const first = attackerId ?? f.team_a_id;
                const second = defenderId ?? f.team_b_id;
                return (
                  <div
                    key={f.id}
                    className={`chamfer flex flex-wrap items-center gap-3 border bg-char-2 px-4 py-3 ${
                      editingId === f.id ? "border-amber/60" : "border-bone/10"
                    }`}
                  >
                    <span className="chamfer-sm border border-bone/25 px-2 py-1 font-stat text-[10px] uppercase tracking-widest text-bone/80">
                      {typeLabel(f.type)}
                    </span>
                    <p className="min-w-0 flex-1 font-display text-xl font-extrabold uppercase leading-tight">
                      <span className={f.winner_team_id === first ? "text-amber" : "text-bone/70"}>
                        {nameOf(first)}
                      </span>
                      {f.type === "rush" && <span className="font-stat text-[10px] text-ash"> (ATK)</span>}
                      <span className="px-2 text-ash">vs</span>
                      <span className={f.winner_team_id === second ? "text-amber" : "text-bone/70"}>
                        {nameOf(second)}
                      </span>
                      {f.type === "rush" && <span className="font-stat text-[10px] text-ash"> (DEF)</span>}
                    </p>
                    <span className="font-stat text-xs uppercase tracking-widest text-amber">
                      Won: {nameOf(f.winner_team_id)}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        className="!px-4 !py-1 !text-base"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(f.id);
                          setForm(toForm(f));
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
                        onClick={() => remove(f)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
