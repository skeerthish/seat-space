function isoOffset(date, amount) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export function analyticsFromBookings(rows, totalSeats, today, allowWeekends = false) {
  const reportingStart = isoOffset(today, -89);
  const reportingRows = rows.filter((row) => row.bookingDate >= reportingStart && row.bookingDate <= today);
  const recent = reportingRows.filter((row) => row.status !== "cancelled");
  const attended = recent.filter((row) => row.status !== "no_show");
  const days = new Map();
  const hours = Array.from({ length: 10 }, (_, index) => ({ hour: index + 8, bookings: 0 }));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => ({ day, bookings: 0 }));
  const zones = new Map();
  const seats = new Map();
  const departments = new Map();
  for (const row of recent) {
    days.set(row.bookingDate, (days.get(row.bookingDate) ?? 0) + 1);
    const weekday = new Date(`${row.bookingDate}T12:00:00Z`).getUTCDay();
    weekdays[weekday].bookings += 1;
    for (let hour = Math.max(8, row.startHour); hour < Math.min(18, row.endHour); hour += 1) hours[hour - 8].bookings += 1;
    zones.set(row.zone, (zones.get(row.zone) ?? 0) + 1);
    const department = row.department ?? "Unassigned";
    departments.set(department, (departments.get(department) ?? 0) + 1);
    const seat = seats.get(row.seatId) ?? { label: row.seatLabel, zone: row.zone, bookings: 0 };
    seat.bookings += 1;
    seats.set(row.seatId, seat);
  }
  const reportingDays = Array.from({ length: 90 }, (_, index) => isoOffset(today, index - 89))
    .filter((date) => {
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      return allowWeekends || (weekday !== 0 && weekday !== 6);
    }).length;
  const bookedHours = attended.reduce((sum, row) => sum + Math.max(0, Math.min(18, row.endHour) - Math.max(8, row.startHour)), 0);
  const peak = Math.max(0, ...days.values());
  const totalBookings = recent.length;
  const uniqueEmployees = new Set(recent.map((row) => row.userId)).size;
  const completed = reportingRows.filter((row) => row.status === "completed").length;
  const noShows = reportingRows.filter((row) => row.status === "no_show").length;
  const cancelled = reportingRows.filter((row) => row.status === "cancelled").length;
  const sortedZones = [...zones.entries()].sort((a, b) => b[1] - a[1]);
  const trend = Array.from({ length: 14 }, (_, index) => {
    const date = isoOffset(today, index - 13);
    return { date, bookings: days.get(date) ?? 0 };
  });
  return {
    totalBookings,
    uniqueEmployees,
    bookedHours,
    reportingDays,
    peakDailyBookings: peak,
    utilisation: totalSeats && reportingDays ? Number(((bookedHours / (reportingDays * totalSeats * 10)) * 100).toFixed(1)) : 0,
    averageDuration: attended.length ? Number((attended.reduce((sum, row) => sum + (row.endHour - row.startHour), 0) / attended.length).toFixed(1)) : 0,
    noShowRate: completed + noShows ? Number(((noShows / (completed + noShows)) * 100).toFixed(1)) : 0,
    cancellationRate: reportingRows.length ? Number(((cancelled / reportingRows.length) * 100).toFixed(1)) : 0,
    mostUsedZone: sortedZones[0]?.[0] ?? "No data",
    hourly: hours,
    weekdays: allowWeekends ? weekdays : weekdays.slice(1, 6),
    trend,
    zoneUtilisation: sortedZones.map(([zone, bookings]) => ({ zone, bookings, share: totalBookings ? Math.round((bookings / totalBookings) * 100) : 0 })),
    departmentUsage: [...departments.entries()].sort((a, b) => b[1] - a[1]).map(([department, bookings]) => ({ department, bookings })),
    seatRanking: [...seats.values()].sort((a, b) => b.bookings - a.bookings).slice(0, 8),
  };
}
