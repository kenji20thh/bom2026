"use client";

import { useState } from "react";
import AdminConsole from "./AdminConsole";
import FightsPanel from "./FightsPanel";
import TacticalPanel from "./TacticalPanel";
import PlayerWeaponsPanel from "./PlayerWeaponsPanel";
import PlayerCharactersPanel from "./PlayerCharactersPanel";

const TABS = [
  { id: "results", label: "Room results" },
  { id: "fights", label: "Fights" },
  { id: "tactical", label: "Tactical tracking" },
  { id: "weapons", label: "Player weapons" },
  { id: "characters", label: "Player characters" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * All panels stay mounted and the inactive one is only hidden, so switching tabs
 * never loses what was typed into the room results.
 */
export default function AdminTabs() {
  const [tab, setTab] = useState<TabId>("results");

  return (
    <div>
      <div role="tablist" className="mb-8 flex gap-1 border-b border-bone/10">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-4 py-3 font-display text-lg font-bold uppercase tracking-wider transition-colors ${
              tab === t.id ? "border-ember text-ember" : "border-transparent text-bone/60 hover:text-bone"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div hidden={tab !== "results"}>
        <AdminConsole />
      </div>
      <div hidden={tab !== "fights"}>
        <FightsPanel />
      </div>
      <div hidden={tab !== "tactical"}>
        <TacticalPanel />
      </div>
      <div hidden={tab !== "weapons"}>
        <PlayerWeaponsPanel />
      </div>
      <div hidden={tab !== "characters"}>
        <PlayerCharactersPanel />
      </div>
    </div>
  );
}
