"use client";

import { Label } from "@/components/ui/label";
import { cardCategoryChoices } from "@/lib/card-category";
import { FORM_FIELD_INPUT_CLASS, SEARCH_BAR_SELECT_CLASS } from "@/lib/search-bar-styles";
import { cn } from "@/lib/utils";

export function CardCategoryField({
  value,
  onChange,
  taxonomyOptions = [],
  currentValue,
}: {
  value: string;
  onChange: (value: string) => void;
  taxonomyOptions?: { value: string; label: string }[];
  currentValue?: string | null;
}) {
  const choices = cardCategoryChoices(taxonomyOptions, currentValue ?? value);
  return (
    <div>
      <Label htmlFor="card-category">卡種</Label>
      <select
        id="card-category"
        aria-label="卡種"
        value={choices.some((option) => option.value === value) ? value : ""}
        onChange={(event) => onChange(event.target.value)}
        className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS, FORM_FIELD_INPUT_CLASS)}
      >
        {choices.map((option) => (
          <option key={option.value || "unset"} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-muted-foreground">未設定時，網店不會顯示卡種。</p>
    </div>
  );
}
