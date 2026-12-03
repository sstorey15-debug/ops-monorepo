const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseLocalDate(value) {
  const match = dateOnly.exec(value ?? "");
  if (!match) throw new Error("Use a reporting date in YYYY-MM-DD form");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) throw new Error("Invalid reporting date");
  return date;
}

function shift(date, days) {
  return new Date(+date + days * 86_400_000);
}

function month(date, offset) {
  const first = new Date(date);
  first.setUTCDate(1);
  first.setUTCMonth(first.getUTCMonth() + offset);
  return first;
}

export function reportingPeriods(reportingDate, asOf, timeZone = "America/Chicago") {
  const date = parseLocalDate(reportingDate);
  const timeFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  function localMidnight(day) {
    let utc = +day;
    for (let attempt = 0; attempt < 4; attempt++) {
      const {year, month, day: localDay, hour, minute, second} = Object.fromEntries(timeFormatter.formatToParts(utc)
        .filter(part => part.type !== "literal").map(part => [part.type, part.value]));
      const wallTime = Date.parse(`${year}-${month}-${localDay}T${hour}:${minute}:${second}Z`);
      if (wallTime === +day) return utc;
      utc += +day - wallTime;
    }
    throw new Error("Unable to resolve local midnight");
  }
  const monday = shift(date, -((date.getUTCDay() + 6) % 7));
  const ranges = {
    daily: [date, shift(date, 1)],
    weekly: [monday, shift(monday, 7)],
    monthly: [month(date, 0), month(date, 1)],
  };
  return Object.fromEntries(Object.entries(ranges).map(([name, [start, end]]) => {
    const from = localMidnight(start);
    const plannedEnd = localMidnight(end);
    const to = Math.min(plannedEnd, asOf);
    if (!Number.isSafeInteger(asOf) || to <= from) throw new Error("Reporting period has not started");
    return [name, {from, to, asOf, plannedEnd, timeZone, elapsedPeriod: to === plannedEnd}];
  }));
}
