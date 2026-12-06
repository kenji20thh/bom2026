"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import Skeleton from "@/components/ui/Skeleton";
import {
  ApiError,
  getDayTeams,
  getDays,
  getRoomPlayerStats,
  getRoomResults,
  getRooms,
  getTeam,
  getTournament,
  submitRoomResults,
} from "@/lib/api";
import { clearSession, isAdmin } from "@/lib/auth";
import { formatSurvival, parseSurvival } from "@/lib/format";
import type {
  Room,
  RoomTeamSummary,
  SubmitTeamResult,
  Team,
  TournamentDay,
} from "@/types";
import DayRoomPicker from "./DayRoomPicker";
import TeamResultRow, { Draft, draftError, emptyDraft, playing } from "./TeamResultRow";

function toPayload(team: Team, d: Draft): SubmitTeamResult {
  return {
    team_id: team.id,
    placement: Number(d.placement),
    survival_seconds: parseSurvival(d.survival) ?? 0,
    // Only players who actually played are saved (no stat row = did not play this room).
    players: playing(team, d).map((p) => ({
      player_id: p.id,
      kills:
        d.kills[p.id] === undefined || d.kills[p.id] === ""
          ? 0
          : Number(d.kills[p.id]),
      first_blood: d.firstBloodPlayerId === p.id,
    })),
  };
}

export default function AdminConsole() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [days, setDays] = useState<TournamentDay[]>([]);
  const [dayId, setDayId] = useState(0);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [session, setSession] = useState(1);
  const [teamSession, setTeamSession] = useState<Record<number, number>>({});
  const [roomId, setRoomId] = useState<number | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [saved, setSaved] = useState<RoomTeamSummary[]>([]);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [busy, setBusy] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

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

  // auth guard + initial days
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

  // day change: rooms + teams (with players)
  useEffect(() => {
    if (!dayId) return;
    let cancelled = false;
    Promise.all([getRooms(dayId), getDayTeams(dayId)])
      .then(async ([r, dt]) => {
        const full = await Promise.all(dt.map((x) => getTeam(x.team_id)));
        if (cancelled) return;
        const bySession: Record<number, number> = {};
        dt.forEach((x) => (bySession[x.team_id] = x.session ?? 1));
        // Start on the session that is live now, else the first one with teams.
        const live = r.find((x) => x.status === "live");
        const firstSession = live
          ? (live.session ?? 1)
          : Math.min(...(dt.length ? dt.map((x) => x.session ?? 1) : [1]));
        setRooms(r);
        setTeams(full);
        setTeamSession(bySession);
        setSession(firstSession);
        setRoomId(
          (
            r.find((x) => (x.session ?? 1) === firstSession && x.status === "live") ??
            r.find((x) => (x.session ?? 1) === firstSession)
          )?.id ?? null,
        );
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [dayId, fail]);

  // Only the teams and rooms of the selected session are shown.
  const sessions = useMemo(
    () =>
      Array.from(new Set(Object.values(teamSession).concat(rooms.map((r) => r.session ?? 1)))).sort(
        (a, b) => a - b,
      ),
    [teamSession, rooms],
  );
  const sessionRooms = useMemo(
    () => rooms.filter((r) => (r.session ?? 1) === session),
    [rooms, session],
  );
  const sessionTeams = useMemo(
    () => teams.filter((t) => (teamSession[t.id] ?? 1) === session),
    [teams, teamSession, session],
  );

  function changeSession(s: number) {
    setSession(s);
    const inSession = rooms.filter((r) => (r.session ?? 1) === s);
    setRoomId((inSession.find((r) => r.status === "live") ?? inSession[0])?.id ?? null);
  }

  // Refresh only the saved summary (used after a save; drafts are left as typed).
  const loadSaved = useCallback(() => {
    if (!roomId) return setSaved([]);
    getRoomResults(roomId)
      .then(setSaved)
      .catch(() => {});
  }, [roomId]);

  // Room change: load what is already saved and pre-fill the form with it,
  // so an opened room shows its existing placements and kills instead of zeros.
  useEffect(() => {
    setNotice(null);
    setDrafts({});
    setSaved([]);
    if (!roomId) return;
    let cancelled = false;
    Promise.all([getRoomResults(roomId), getRoomPlayerStats(roomId)])
      .then(([summary, stats]) => {
        if (cancelled) return;
        setSaved(summary);
        const next: Record<number, Draft> = {};
        for (const row of summary) {
          const team = teams.find((t) => t.id === row.team_id);
          if (!team) continue;
          const lines = stats.filter((s) => s.team_id === row.team_id);
          const played = new Set(lines.map((l) => l.player_id));
          const kills: Record<number, string> = {};
          const dnp: Record<number, boolean> = {};
          for (const pl of team.players ?? []) {
            if (played.has(pl.id)) {
              kills[pl.id] = String(
                lines.find((l) => l.player_id === pl.id)?.kills ?? 0,
              );
            } else {
              dnp[pl.id] = true; // no saved line = did not play this room
            }
          }
          next[row.team_id] = {
            placement: String(row.placement),
            survival: row.survival_seconds
              ? formatSurvival(row.survival_seconds)
              : "",
            kills,
            firstBloodPlayerId:
              lines.find((l) => l.first_blood)?.player_id ?? null,
            dnp,
          };
        }
        setDrafts(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [roomId, teams]);

  const savedByTeam = useMemo(
    () => new Map(saved.map((s) => [s.team_id, s])),
    [saved],
  );

  const duplicates = useMemo(() => {
    const count = new Map<string, number>();
    Object.values(drafts).forEach(
      (d) =>
        d.placement &&
        count.set(d.placement, (count.get(d.placement) ?? 0) + 1),
    );
    return count;
  }, [drafts]);

  async function save(list: Team[]) {
    if (!roomId || list.length === 0) return;
    setBusy((b) => [...b, ...list.map((t) => t.id)]);
    try {
      await submitRoomResults(
        roomId,
        list.map((t) => toPayload(t, drafts[t.id] ?? emptyDraft)),
      );
      setNotice({
        tone: "ok",
        text: `Saved ${list.map((t) => t.name).join(", ")}`,
      });
      loadSaved();
    } catch (e) {
      fail(e);
    } finally {
      setBusy((b) => b.filter((id) => !list.some((t) => t.id === id)));
    }
  }

  const fillable = sessionTeams.filter(
    (t) =>
      (drafts[t.id]?.placement ?? "") !== "" && !draftError(t, drafts[t.id]),
  );

  if (!ready) return null;
  if (error) return <ErrorState message={error} />;
  if (loading) return <Skeleton className="h-40" />;
  if (days.length === 0)
    return (
      <EmptyState title="No days yet" hint="Create tournament days first." />
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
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
        <div className="flex gap-3">
          <Button
            type="button"
            disabled={fillable.length === 0 || busy.length > 0}
            onClick={() => save(fillable)}
          >
            Submit all filled ({fillable.length})
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              clearSession();
              router.replace("/admin/login");
            }}
          >
            Log out
          </Button>
        </div>
      </div>
      <p className="border-l-2 border-amber pl-3 text-sm text-bone/70">
        Untick <b>Played</b> for anyone who didn&apos;t play: they get no stats for
        this room and it won&apos;t appear in their profile. Re-submitting a team
        replaces its previous result, so to correct a team re-enter{" "}
        <b>every</b> player who played.
      </p>

      <p
        aria-live="polite"
        className={`min-h-5 font-stat text-xs ${notice?.tone === "ok" ? "text-amber" : "text-danger"}`}
      >
        {notice?.text}
      </p>

      {!roomId ? (
        <EmptyState
          title="No room selected"
          hint="Create a room for this session first."
        />
      ) : sessionTeams.length === 0 ? (
        <EmptyState title="No teams assigned to this session" />
      ) : (
        <div className="space-y-4">
          {sessionTeams.map((t) => {
            const d = drafts[t.id] ?? emptyDraft;
            return (
              <TeamResultRow
                key={t.id}
                team={t}
                draft={d}
                saved={savedByTeam.get(t.id)}
                duplicate={
                  !!d.placement && (duplicates.get(d.placement) ?? 0) > 1
                }
                busy={busy.includes(t.id)}
                onChange={(nd) => setDrafts((all) => ({ ...all, [t.id]: nd }))}
                onSubmit={() => !draftError(t, d) && save([t])}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}