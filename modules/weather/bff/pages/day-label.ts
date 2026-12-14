/** "Today", "Tomorrow", then the weekday, such as "Friday", for the report's days in order. */
export const dayLabel = (date: string, index: number) =>
  index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
