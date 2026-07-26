export function analyticsFromBookings(rows: Array<{
  status: string; bookingDate: string; startHour: number; endHour: number; zone: string; department: string | null;
  seatId: string; seatLabel: string; userId: string;
}>, totalSeats: number, today: string): {
  totalBookings: number; uniqueEmployees: number; averageDailyOccupancy: number; peakOccupancy: number; utilisation: number;
  averageDuration: number; noShowRate: number; cancellationRate: number; mostUsedZone: string;
  hourly: { hour: number; bookings: number }[]; weekdays: { day: string; bookings: number }[]; trend: { date: string; bookings: number }[];
  zoneUtilisation: { zone: string; bookings: number; share: number }[]; departmentUsage: { department: string; bookings: number }[];
  seatRanking: { label: string; zone: string; bookings: number }[];
};
