type TimeUnit = 'hour' | 'minute';

export function adjustReminderTime(time: string, unit: TimeUnit, direction: -1 | 1): string {
  const [hours, minutes] = time.split(':').map(Number);
  const adjustment = unit === 'hour' ? 60 : 5;
  const totalMinutes = (((hours * 60 + minutes + adjustment * direction) % 1440) + 1440) % 1440;
  const nextHours = Math.floor(totalMinutes / 60);
  const nextMinutes = totalMinutes % 60;

  return `${String(nextHours).padStart(2, '0')}:${String(nextMinutes).padStart(2, '0')}`;
}
