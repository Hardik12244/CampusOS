"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Input } from "./Input";

interface TagPickerProps {
  label: string;
  helperText?: string;
  suggestions: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  chipTone?: "lime" | "lavender" | "sky" | "butter";
  placeholder?: string;
  maxItems?: number;
}

const CHIP_SELECTED_CLASSES = {
  lime: "bg-[#C8F36A] border-[#171717] text-[#171717]",
  lavender: "bg-[#E9DFFF] border-[#171717] text-[#171717]",
  sky: "bg-[#DCEEFF] border-[#171717] text-[#171717]",
  butter: "bg-[#FFF0A8] border-[#171717] text-[#171717]",
};

export function TagPicker({
  label,
  helperText,
  suggestions,
  selected,
  onChange,
  chipTone = "lime",
  placeholder = "Add custom item...",
  maxItems = 20,
}: TagPickerProps) {
  const [customValue, setCustomValue] = useState("");

  function toggleItem(item: string) {
    const exists = selected.some((entry) => entry.toLowerCase() === item.toLowerCase());
    if (exists) {
      onChange(selected.filter((entry) => entry.toLowerCase() !== item.toLowerCase()));
      return;
    }
    if (selected.length >= maxItems) return;
    onChange([...selected, item]);
  }

  function addCustom() {
    const trimmed = customValue.trim();
    if (!trimmed) return;
    if (!selected.some((entry) => entry.toLowerCase() === trimmed.toLowerCase())) {
      if (selected.length < maxItems) {
        onChange([...selected, trimmed]);
      }
    }
    setCustomValue("");
  }

  const customOnly = selected.filter(
    (item) => !suggestions.some((s) => s.toLowerCase() === item.toLowerCase()),
  );

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-[#171717]">{label}</p>
          <span className="text-xs text-[#78716C]">
            {selected.length}/{maxItems} selected
          </span>
        </div>
        {helperText && <p className="mt-0.5 text-xs text-[#78716C]">{helperText}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {suggestions.map((item) => {
          const isSelected = selected.some((entry) => entry.toLowerCase() === item.toLowerCase());
          return (
            <button
              key={item}
              type="button"
              onClick={() => toggleItem(item)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                isSelected
                  ? CHIP_SELECTED_CLASSES[chipTone]
                  : "border-[#E7E5E0] bg-white text-[#44403C] hover:border-[#171717]/40 hover:bg-[#F4F3EF]"
              }`}
            >
              <span>{item}</span>
              {isSelected && <X className="h-3 w-3" />}
            </button>
          );
        })}

        {customOnly.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => toggleItem(item)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${CHIP_SELECTED_CLASSES[chipTone]}`}
          >
            <span>{item}</span>
            <X className="h-3 w-3" />
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <Input
          value={customValue}
          onChange={(event) => setCustomValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addCustom();
            }
          }}
          placeholder={placeholder}
          maxLength={40}
          className="h-10"
        />
        <button
          type="button"
          onClick={addCustom}
          disabled={!customValue.trim() || selected.length >= maxItems}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-4 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}
