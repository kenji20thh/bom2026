export interface Tournament {
  id: number;
  name: string;
  slug: string;
  season: string;
  start_date: string;
  end_date: string;
  status: "upcoming" | "ongoing" | "completed" | string;
}

export interface Player {
  id: number;
  team_id: number;
  ign: string;
  real_name: string;
  role: string;
  is_captain?: boolean;
  photo_url: string;
  region: string;
  country: string;
}

export interface Team {
  id: number;
  tournament_id: number;
  name: string;
  tag: string;
  logo_url: string;
  region: string;
  country: string;
  slot_number: number;
  players?: Player[];
}

export interface Room {
  id: number;
  tournament_day_id: number;
  room_number: number;
  /** Lobby (session) this room belongs to within the day, starting at 1. Missing = 1. */
  session?: number;
  map_name: string;
  scheduled_at: string;
  status: "upcoming" | "live" | "completed" | string;
}

export interface TournamentDay {
  id: number;
  tournament_id: number;
  name: string;
  day_order: number;
  date: string;
  rooms?: Room[];
}

export interface DayTeam {
  id: number;
  tournament_day_id: number;
  team_id: number;
  /**
   * Lobby (session) the team plays in that day, starting at 1. A day can hold
   * several sessions of 12 teams (e.g. Knockout Phase 1 has 2). Missing = 1.
   */
  session?: number;
  team: Team;
}

export interface RoomTeamSummary {
  team_id: number;
  team_name: string;
  placement: number;
  /** Seconds the team survived in the room (0 = not entered). */
  survival_seconds?: number;
  total_kills: number;
  placement_points: number;
  kill_points: number;
  total_points: number;
}

export interface RoomPlayerStat {
  team_id: number;
  player_id: number;
  kills: number;
  first_blood: boolean;
}

export interface TeamStanding {
  team_id: number;
  team_name: string;
  rooms_played: number;
  placement_points: number;
  kill_points: number;
  /** Points deducted by penalties (already subtracted from total_points). */
  penalty_points?: number;
  total_points: number;
}

/** A points deduction given to a team on one tournament day. */
export interface TeamPenalty {
  id: number;
  tournament_day_id: number;
  team_id: number;
  /** Positive number; subtracted from the team's total that day. */
  points: number;
  reason?: string;
}

export interface PlayerLeaderboardEntry {
  player_id: number;
  ign: string;
  team_id: number;
  team_name: string;
  total_kills: number;
  rooms_played: number;
  first_bloods?: number;
}

export interface SubmitTeamResult {
  team_id: number;
  placement: number;
  /** Seconds the team survived in the room. */
  survival_seconds: number;
  players: { player_id: number; kills: number, first_blood: boolean }[];
}

export interface LoginResponse {
  token: string;
  role: "user" | "admin";
  username: string;
}



export interface PlayerProfilePlayer {
  id: number;
  ign: string;
  real_name: string;
  role: string;
  is_captain?: boolean;
  photo_url: string;
  region: string;
  country: string;
}

export interface PlayerProfileTeam {
  id: number;
  name: string;
  tag: string;
  logo_url: string;
  region: string;
  country: string;
}

export interface PlayerOverallStats {
  total_kills: number;
  rooms_played: number;
  kills_per_room: number;
  placement_points_per_room: number;
  average_placement: number;
  booyahs: number;
  first_bloods: number;
  kill_participation: number;
  headshot_kills: number; // entered by an admin, 0 until entered
}

export interface PlayerRoomStats {
  room_id: number;
  room_number: number;
  map_name: string;
  placement: number;
  placement_points: number;
  kills: number;
  first_blood: boolean;
  team_kills: number;
  kill_participation: number;
}

export interface PlayerDayStats {
  day_id: number;
  day_name: string;
  day_order: number;
  date: string;
  total_kills: number;
  placement_points: number;
  first_bloods: number;
  booyahs: number;
  rooms_played: number;
  rooms: PlayerRoomStats[];
}

export interface Weapon {
  id: number;
  name: string;
  category: string;
  image_url: string;
}

// Admin: kills a player got with one weapon.
export interface PlayerWeaponKill {
  weapon_id: number;
  kills: number;
}

export interface PlayerWeaponStat {
  weapon_id: number;
  name: string;
  category: string;
  image_url: string;
  kills: number;
  percentage: number; // share of the kills recorded with weapons, 0-100
}

// One of the characters a player uses most. slot 1 = main. character = picture file name
// (no extension) in public/characters/.
export interface PlayerCharacter {
  slot: number;
  character: string;
}

export interface PlayerProfile {
  player: PlayerProfilePlayer;
  team: PlayerProfileTeam;
  overall: PlayerOverallStats;
  days: PlayerDayStats[];
  top_weapons?: PlayerWeaponStat[];
  top_characters?: PlayerCharacter[];
}

export interface TeamStaff {
  id: number;
  team_id: number;
  name: string;
  real_name: string;
  role: string;
  photo_url: string;
  country: string;
}

export interface TeamProfileTeam {
  id: number; name: string; tag: string; logo_url: string; region: string; country: string;
}

export interface TeamOverallStats {
  total_kills: number; rooms_played: number; kills_per_room: number;
  average_placement: number; booyahs: number;
  /** Average survival time in seconds (0 = no data yet). */
  average_survival_seconds?: number;
}

export interface TeamPlayerStats {
  player_id: number; ign: string; role: string; is_captain?: boolean; photo_url: string; country: string;
  total_kills: number; rooms_played: number; kill_participation: number;
}

export interface TeamRoomHistory {
  room_id: number; room_number: number; map_name: string; day_name: string;
  placement: number; survival_seconds?: number; team_kills: number; placement_points: number; total_points: number;
}

export interface TeamMapStats {
  map_name: string; rooms_played: number; total_kills: number;
  average_placement: number; booyahs: number;
  /** Average survival time in seconds (0 = no data yet). */
  average_survival_seconds?: number;
}

// Team kills from one weapon category (AR, SMG, Sniper...).
export interface TeamWeaponCategoryStat {
  category: string;
  kills: number;
  percentage: number; // share of the kills recorded with weapons, 0-100
}

/** landing = both teams land on the same spot; rush = one team attacks a team holding position; last_zone = 4v4 with 2 teams left. */
export type FightType = "landing" | "rush" | "last_zone";

/** One 4v4 fight inside a room. For rush fights, attacker_team_id is the team that attacked. */
export interface RoomFight {
  id: number;
  room_id: number;
  type: FightType;
  team_a_id: number;
  team_b_id: number;
  attacker_team_id: number | null;
  winner_team_id: number;
}

export interface SubmitFight {
  type: FightType;
  team_a_id: number;
  team_b_id: number;
  /** Rush fights only: must be team_a_id or team_b_id. */
  attacker_team_id?: number | null;
  winner_team_id: number;
}

export interface FightRecord {
  played: number; wins: number; losses: number;
  /** 0-100 (0 when no fights were played). */
  win_rate: number;
}

export interface TeamFightStats {
  total: FightRecord;
  landing: FightRecord;
  defending: FightRecord;
  attacking: FightRecord;
  last_zone: FightRecord;
}

export interface TeamProfile {
  team: TeamProfileTeam;
  overall: TeamOverallStats;
  players: TeamPlayerStats[];
  rooms: TeamRoomHistory[];
  maps: TeamMapStats[];
  weapon_categories?: TeamWeaponCategoryStat[];
  fights?: TeamFightStats;
  tactical?: TeamTacticalStats;
}












// A league the logged-in player belongs to: their own region league, Global, and any private leagues they joined.



export interface TournamentDay {
  id: number;
  tournament_id: number;
  name: string;
  day_order: number;
  date: string;
  deadline: string;
  rooms?: Room[];
}





/* ---------- Tactical tracking (mid game position) ---------- */

/** The 4 main types of a mid game position observation. */
export type TacticalType = "holding" | "moving" | "recuperating" | "eliminated";
export type HoldingSubType = "very_middle" | "mid" | "edge" | "outside_zone";
export type MovingSubType = "rotating" | "direct" | "recuperating";
export type ZoneSide = "inside" | "outside";

/**
 * One saved observation of a team in a room.
 * holding: sub_type (distance_km when outside_zone) · moving: sub_type + distance_km ·
 * recuperating: zone_side (distance_km when outside) · eliminated: nothing else.
 */
export interface TacticalObservation {
  id: number;
  room_id: number;
  team_id: number;
  type: TacticalType;
  sub_type: HoldingSubType | MovingSubType | null;
  zone_side: ZoneSide | null;
  distance_km: number | null;
  created_at: string;
  updated_at: string;
}

export interface SubmitTacticalObservation {
  team_id: number;
  type: TacticalType;
  sub_type?: HoldingSubType | MovingSubType;
  zone_side?: ZoneSide;
  distance_km?: number;
}

/** A team's mid game position tracking, shown on the team page. */
export interface TeamTacticalStats {
  total: number;
  holding: {
    count: number;
    very_middle: number;
    mid: number;
    edge: number;
    outside_zone: number;
    avg_outside_km: number | null;
  };
  moving: {
    count: number;
    rotating: number;
    direct: number;
    recuperating: number;
    /** Average distance from the zone. */
    avg_distance_km: number | null;
  };
  recuperating: {
    count: number;
    inside: number;
    outside: number;
    avg_outside_km: number | null;
  };
  eliminated: {
    count: number;
  };
  /** Latest observations, newest first. */
  recent: TacticalRecent[];
}

export interface TacticalRecent {
  id: number;
  room_number: number;
  day_name: string;
  type: TacticalType;
  sub_type: HoldingSubType | MovingSubType | null;
  zone_side: ZoneSide | null;
  distance_km: number | null;
  created_at: string;
}
