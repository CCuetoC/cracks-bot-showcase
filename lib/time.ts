const LIMA_TIME_ZONE = "America/Lima";

const limaDateTimeFormatter = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: LIMA_TIME_ZONE,
});

/** Format a stored instant for people in Peru without depending on the host timezone. */
export function formatLimaDateTime(value: Date | string): string {
  return limaDateTimeFormatter.format(value instanceof Date ? value : new Date(value));
}
