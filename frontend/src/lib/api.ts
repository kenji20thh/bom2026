import type {
  DayTeam,
  LoginResponse,
  Player,
  PlayerLeaderboardEntry,
  PlayerProfile,
  Room,
  RoomFight,
  RoomPlayerStat,
  SubmitFight,
  SubmitTacticalObservation,
  TacticalObservation,
  RoomTeamSummary,
  SubmitTeamResult,
  Team,
  TeamProfile,
  TeamStaff,
  TeamPenalty,
  TeamStanding,
  Tournament,
  TournamentDay,
  PlayerCharacter,
  PlayerWeaponKill,
  Weapon,
} from "@/types";
import { getToken } from "./auth";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api/v1";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  auth = false,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers as Record<string, string>) },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Cannot reach the server", 0);
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(body.error ?? "Something went wrong", res.status);
  }
  return body as T;
}

// Go can return null for empty lists, so normalise to [].
async function list<T>(path: string): Promise<T[]> {
  const res = await request<{ data: T[] | null }>(path);
  return res.data ?? [];
}

async function one<T>(path: string): Promise<T> {
  const res = await request<{ data: T }>(path);
  return res.data;
}

/* ---------- public ---------- */
export const getTournament = (slug: string) =>
  one<Tournament>(`/tournaments/${slug}`);
export const getTeams = (tournamentId: number) =>
  list<Team>(`/teams?tournament_id=${tournamentId}`);
export const getTeam = (id: number) => one<Team>(`/teams/${id}`);
export const getPlayers = (teamId: number) =>
  list<Player>(`/players?team_id=${teamId}`);
export const getDays = (tournamentId: number) =>
  list<TournamentDay>(`/tournament-days?tournament_id=${tournamentId}`);
export const getDay = (id: number) =>
  one<TournamentDay>(`/tournament-days/${id}`);
export const getDayTeams = (dayId: number) =>
  list<DayTeam>(`/tournament-days/${dayId}/teams`);
export const getRooms = (dayId: number) =>
  list<Room>(`/rooms?tournament_day_id=${dayId}`);
export const getRoomResults = (roomId: number) =>
  list<RoomTeamSummary>(`/rooms/${roomId}/results`);
export const getRoomFights = (roomId: number) =>
  list<RoomFight>(`/rooms/${roomId}/fights`);
export const getStandings = (tournamentId: number) =>
  list<TeamStanding>(`/standings?tournament_id=${tournamentId}`);
export const getPenalties = (tournamentId: number) =>
  list<TeamPenalty>(`/penalties?tournament_id=${tournamentId}`);
/**
 * Kills ranking. Pass dayId to count only the rooms of that tournament day, and
 * session (1 or 2, needs dayId) to count only that session's rooms of the day.
 */
export const getPlayerLeaderboard = (
  tournamentId: number,
  dayId?: number,
  session?: number,
) =>
  list<PlayerLeaderboardEntry>(
    `/player-leaderboard?tournament_id=${tournamentId}${
      dayId ? `&day_id=${dayId}` : ""
    }${dayId && session ? `&session=${session}` : ""}`,
  );
export const getPlayerProfile = (playerId: number) =>
  one<PlayerProfile>(`/players/${playerId}`);

/* ---------- admin ---------- */
// The login response is NOT wrapped in { data }. The only account is the admin.
export const login = (username: string, password: string) =>
  request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });


export const submitRoomResults = (roomId: number, teams: SubmitTeamResult[]) =>
  request<{ message: string }>(
    `/rooms/${roomId}/results`,
    { method: "POST", body: JSON.stringify({ teams }) },
    true,
  );
/** 4v4 fights (admin). The server checks both teams play in the room's day and session. */
export const createRoomFight = (roomId: number, fight: SubmitFight) =>
  request<{ data: RoomFight }>(
    `/rooms/${roomId}/fights`,
    { method: "POST", body: JSON.stringify(fight) },
    true,
  ).then((r) => r.data);
export const updateRoomFight = (fightId: number, fight: SubmitFight) =>
  request<{ data: RoomFight }>(
    `/fights/${fightId}`,
    { method: "PUT", body: JSON.stringify(fight) },
    true,
  ).then((r) => r.data);
export const deleteRoomFight = (fightId: number) =>
  request<{ message: string }>(`/fights/${fightId}`, { method: "DELETE" }, true);
/** Tactical tracking / mid game position (admin). The server checks the team plays in the room's day and session. */
export const getTacticalObservations = async (roomId: number) => {
  const res = await request<{ data: TacticalObservation[] | null }>(
    `/rooms/${roomId}/tactical-observations`,
    {},
    true,
  );
  return res.data ?? [];
};
export const createTacticalObservation = (roomId: number, obs: SubmitTacticalObservation) =>
  request<{ data: TacticalObservation }>(
    `/rooms/${roomId}/tactical-observations`,
    { method: "POST", body: JSON.stringify(obs) },
    true,
  ).then((r) => r.data);
export const updateTacticalObservation = (id: number, obs: SubmitTacticalObservation) =>
  request<{ data: TacticalObservation }>(
    `/tactical-observations/${id}`,
    { method: "PUT", body: JSON.stringify(obs) },
    true,
  ).then((r) => r.data);
export const deleteTacticalObservation = (id: number) =>
  request<{ message: string }>(`/tactical-observations/${id}`, { method: "DELETE" }, true);
/** Saved per-player lines of a room (admin). A player with no line did not play. */
export const getRoomPlayerStats = async (roomId: number) => {
  const res = await request<{ data: RoomPlayerStat[] | null }>(
    `/rooms/${roomId}/player-stats`,
    {},
    true,
  );
  return res.data ?? [];
};
export const getWeapons = () => list<Weapon>("/weapons");
export const getPlayerWeaponKills = async (playerId: number) => {
  const res = await request<{ data: PlayerWeaponKill[] | null; headshot_kills?: number }>(
    `/players/${playerId}/weapons`,
    {},
    true,
  );
  return { weapons: res.data ?? [], headshotKills: res.headshot_kills ?? 0 };
};
/**
 * Replaces the player's whole weapon list: send every weapon that has kills.
 * headshotKills is optional: when given, the player's headshot kills total is saved too.
 */
export const savePlayerWeaponKills = (
  playerId: number,
  weapons: PlayerWeaponKill[],
  headshotKills?: number,
) =>
  request<{ message: string }>(
    `/players/${playerId}/weapons`,
    {
      method: "PUT",
      body: JSON.stringify(
        headshotKills === undefined ? { weapons } : { weapons, headshot_kills: headshotKills },
      ),
    },
    true,
  );
/** The characters saved for a player, in order (slot 1 = main) (admin). */
export const getPlayerCharacters = async (playerId: number) => {
  const res = await request<{ data: PlayerCharacter[] | null }>(
    `/players/${playerId}/characters`,
    {},
    true,
  );
  return res.data ?? [];
};
/** Replaces the player's character list: the first name is the main character (max 5). */
export const savePlayerCharacters = (playerId: number, characters: string[]) =>
  request<{ message: string }>(
    `/players/${playerId}/characters`,
    { method: "PUT", body: JSON.stringify({ characters }) },
    true,
  );
export const getTeamProfile = (teamId: number) =>
  one<TeamProfile>(`/teams/${teamId}/stats`);
export const getTeamStaff = (teamId: number) =>
  list<TeamStaff>(`/teams/${teamId}/staff`);
