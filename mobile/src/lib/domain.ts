export function money(paise: number): string {
  if (!Number.isSafeInteger(paise))
    throw new Error("Money must be integer paise");
  const sign = paise < 0 ? "-" : "";
  const absolute = Math.abs(paise);
  const fraction = absolute % 100;
  return `${sign}₹${Math.floor(absolute / 100).toLocaleString("en-IN")}${fraction ? `.${String(fraction).padStart(2, "0")}` : ""}`;
}
export function attendance(attended: number, total: number) {
  if (attended < 0 || total < attended) throw new Error("Invalid attendance");
  return {
    percentage: total ? (attended / total) * 100 : 0,
    can_skip: Math.max(0, Math.floor((attended * 4) / 3 - total)),
    must_attend: Math.max(0, 3 * total - 4 * attended),
  };
}
export function cartTotal(lines: { price_paise: number; quantity: number }[]) {
  return lines.reduce((sum, line) => {
    if (
      !Number.isSafeInteger(line.price_paise) ||
      line.price_paise < 0 ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1
    )
      throw new Error("Invalid cart line");
    return sum + line.price_paise * line.quantity;
  }, 0);
}
export function gradeTarget(earned: number, remaining: number, cutoff: number) {
  if (remaining <= 0) return { required: 0, achievable: earned >= cutoff };
  const required = Math.max(0, ((cutoff - earned) / remaining) * 100);
  return { required, achievable: required <= 100 };
}
export const campusParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (key: string) => parts.find((p) => p.type === key)?.value ?? "";
  return {
    day: get("weekday"),
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
};
export const meals = [
  {
    key: "breakfast",
    label: "Breakfast",
    start: 450,
    end: 540,
    time: "7:30 – 9:00 AM",
  },
  {
    key: "lunch",
    label: "Lunch",
    start: 720,
    end: 840,
    time: "12:00 – 2:00 PM",
  },
  {
    key: "snacks",
    label: "Snacks",
    start: 990,
    end: 1080,
    time: "4:30 – 6:00 PM",
  },
  {
    key: "dinner",
    label: "Dinner",
    start: 1140,
    end: 1260,
    time: "7:00 – 9:00 PM",
  },
];
export function mealNow(date = new Date()) {
  const { minutes, day } = campusParts(date);
  const live = meals.find((m) => minutes >= m.start && minutes < m.end);
  const next = live ?? meals.find((m) => m.start > minutes) ?? meals[0];
  const tomorrow = minutes >= meals[3].end;
  const days = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  return {
    ...next,
    live: !!live,
    tomorrow,
    day: tomorrow ? days[(days.indexOf(day) + 1) % 7] : day,
  };
}

// Parse user-entered rupees with string arithmetic; never multiply a money float.
export function parseRupees(input: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}
