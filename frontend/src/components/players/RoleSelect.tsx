"use client";

import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { roleIcon, roleLabel } from "@/lib/roles";

/** The player roles that can be picked. */
export const PLAYER_ROLES = ["rusher", "support", "bomber", "sniper"] as const;

interface Props {
  /** "all" or one of PLAYER_ROLES */
  value: string;
  onChange: (value: string) => void;
}

type Option = { value: string; label: string; icon?: string };

function RoleIcon({ src }: { src?: string }) {
  if (!src) return <span className="h-6 w-6 shrink-0" aria-hidden="true" />;
  return (
    <Image
      src={src}
      alt=""
      width={24}
      height={24}
      unoptimized
      className="h-6 w-6 shrink-0 object-contain"
    />
  );
}

export default function RoleSelect({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const options: Option[] = useMemo(
    () => [
      { value: "all", label: "ALL ROLES" },
      ...PLAYER_ROLES.map((role) => ({
        value: role,
        label: roleLabel(role),
        icon: roleIcon(role),
      })),
    ],
    [],
  );

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const selected = options[selectedIndex];

  // close when clicking outside
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function openList() {
    setActive(selectedIndex);
    setOpen(true);
  }

  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(i + 1, options.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.max(i - 1, 0));
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (open) choose(active);
        else openList();
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  return (
    <div ref={rootRef} className="relative md:w-64">
      <button
        type="button"
        role="combobox"
        aria-label="Filter by role"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className="flex h-12 w-full items-center gap-3 chamfer border border-bone/10 bg-char-2 px-4 text-left font-stat text-xs uppercase tracking-widest text-bone outline-none focus:border-ember"
      >
        {selected.icon && <RoleIcon src={selected.icon} />}
        <span className="min-w-0 flex-1 truncate">{selected.label}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className={`h-3 w-3 shrink-0 text-ash transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="M2 4.5 6 8.5 10 4.5" />
        </svg>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 overflow-y-auto border border-bone/15 bg-char-2 py-1 shadow-xl shadow-black/50"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const isActive = index === active;
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(index)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2 font-stat text-xs uppercase tracking-widest ${
                  isActive ? "bg-char-3" : ""
                } ${isSelected ? "text-ember" : "text-bone"}`}
              >
                <RoleIcon src={option.icon} />
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
