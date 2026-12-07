import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { scheduleExceptions, trainingGroupSchedules, trainingGroups, trainingSessions } from "@/db/schema";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string) {
  return ISO_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

export function isoWeekday(date: Date) {
  const weekday = date.getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export function addUtcDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function getDateRange(from: string, to: string) {
  return {
    fromDate: new Date(`${from}T00:00:00.000Z`),
    toDate: new Date(`${to}T00:00:00.000Z`),
  };
}

export async function listSchedules(input: { academyId: string; from: string; to: string }) {
  const db = getDb();
  const schedules = await db
    .select({
      id: trainingGroupSchedules.id,
      academyId: trainingGroupSchedules.academyId,
      groupId: trainingGroupSchedules.groupId,
      groupName: trainingGroups.name,
      category: trainingGroups.category,
      dayOfWeek: trainingGroupSchedules.dayOfWeek,
      startTime: trainingGroupSchedules.startTime,
      endTime: trainingGroupSchedules.endTime,
      location: trainingGroupSchedules.location,
      effectiveFrom: trainingGroupSchedules.effectiveFrom,
      effectiveUntil: trainingGroupSchedules.effectiveUntil,
      isActive: trainingGroupSchedules.isActive,
    })
    .from(trainingGroupSchedules)
    .innerJoin(
      trainingGroups,
      and(
        eq(trainingGroups.id, trainingGroupSchedules.groupId),
        eq(trainingGroups.academyId, input.academyId),
      ),
    )
    .where(
      and(
        eq(trainingGroupSchedules.academyId, input.academyId),
        eq(trainingGroupSchedules.isActive, true),
        lte(trainingGroupSchedules.effectiveFrom, input.to),
        or(
          isNull(trainingGroupSchedules.effectiveUntil),
          gte(trainingGroupSchedules.effectiveUntil, input.from),
        ),
      ),
    )
    .orderBy(asc(trainingGroupSchedules.dayOfWeek), asc(trainingGroupSchedules.startTime));

  const sessions = await db
    .select({
      id: trainingSessions.id,
      academyId: trainingSessions.academyId,
      scheduleId: trainingSessions.scheduleId,
      groupId: trainingSessions.groupId,
      groupName: trainingGroups.name,
      category: trainingGroups.category,
      sessionDate: trainingSessions.sessionDate,
      startTime: trainingSessions.startTime,
      endTime: trainingSessions.endTime,
      location: trainingSessions.location,
      status: trainingSessions.status,
    })
    .from(trainingSessions)
    .innerJoin(
      trainingGroups,
      and(
        eq(trainingGroups.id, trainingSessions.groupId),
        eq(trainingGroups.academyId, input.academyId),
      ),
    )
    .where(
      and(
        eq(trainingSessions.academyId, input.academyId),
        gte(trainingSessions.sessionDate, input.from),
        lte(trainingSessions.sessionDate, input.to),
      ),
    )
    .orderBy(asc(trainingSessions.sessionDate), asc(trainingSessions.startTime));

  const exceptions = await db
    .select({
      id: scheduleExceptions.id,
      scheduleId: scheduleExceptions.scheduleId,
      exceptionDate: scheduleExceptions.exceptionDate,
      type: scheduleExceptions.type,
      replacementDate: scheduleExceptions.replacementDate,
      startTime: scheduleExceptions.startTime,
      endTime: scheduleExceptions.endTime,
      location: scheduleExceptions.location,
      reason: scheduleExceptions.reason,
    })
    .from(scheduleExceptions)
    .where(
      and(
        eq(scheduleExceptions.academyId, input.academyId),
        gte(scheduleExceptions.exceptionDate, input.from),
        lte(scheduleExceptions.exceptionDate, input.to),
      ),
    );

  return { schedules, sessions, exceptions };
}

export async function generateSessions(input: {
  academyId: string;
  from: string;
  to: string;
}) {
  const db = getDb();
  const { fromDate, toDate } = getDateRange(input.from, input.to);
  const schedules = await db
    .select({
      id: trainingGroupSchedules.id,
      academyId: trainingGroupSchedules.academyId,
      groupId: trainingGroupSchedules.groupId,
      dayOfWeek: trainingGroupSchedules.dayOfWeek,
      startTime: trainingGroupSchedules.startTime,
      endTime: trainingGroupSchedules.endTime,
      location: trainingGroupSchedules.location,
      effectiveFrom: trainingGroupSchedules.effectiveFrom,
      effectiveUntil: trainingGroupSchedules.effectiveUntil,
    })
    .from(trainingGroupSchedules)
    .where(
      and(
        eq(trainingGroupSchedules.academyId, input.academyId),
        eq(trainingGroupSchedules.isActive, true),
        lte(trainingGroupSchedules.effectiveFrom, input.to),
        or(
          isNull(trainingGroupSchedules.effectiveUntil),
          gte(trainingGroupSchedules.effectiveUntil, input.from),
        ),
      ),
    );

  const exceptions = await db
    .select()
    .from(scheduleExceptions)
    .where(
      and(
        eq(scheduleExceptions.academyId, input.academyId),
        gte(scheduleExceptions.exceptionDate, input.from),
        lte(scheduleExceptions.exceptionDate, input.to),
      ),
    );
  const exceptionsByScheduleDate = new Map(
    exceptions.map((exception) => [
      `${exception.scheduleId}:${exception.exceptionDate}`,
      exception,
    ]),
  );

  const values: Array<typeof trainingSessions.$inferInsert> = [];
  for (let cursor = fromDate; cursor <= toDate; cursor = addUtcDays(cursor, 1)) {
    const sessionDate = toIsoDate(cursor);
    const weekday = isoWeekday(cursor);

    for (const schedule of schedules) {
      const withinValidity =
        sessionDate >= schedule.effectiveFrom &&
        (!schedule.effectiveUntil || sessionDate <= schedule.effectiveUntil);

      const exception = exceptionsByScheduleDate.get(`${schedule.id}:${sessionDate}`);
      if (schedule.dayOfWeek !== weekday || !withinValidity || exception) {
        continue;
      }

      values.push({
        academyId: schedule.academyId,
        groupId: schedule.groupId,
        scheduleId: schedule.id,
        sessionDate,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        location: schedule.location,
        status: "scheduled",
      });
    }
  }

  for (const exception of exceptions) {
    if (exception.type !== "rescheduled" || !exception.replacementDate) continue;
    const schedule = schedules.find((item) => item.id === exception.scheduleId);
    if (!schedule || exception.replacementDate < input.from || exception.replacementDate > input.to) continue;
    const withinValidity =
      exception.replacementDate >= schedule.effectiveFrom &&
      (!schedule.effectiveUntil || exception.replacementDate <= schedule.effectiveUntil);
    if (!withinValidity) continue;
    values.push({
      academyId: schedule.academyId,
      groupId: schedule.groupId,
      scheduleId: schedule.id,
      sessionDate: exception.replacementDate,
      startTime: exception.startTime ?? schedule.startTime,
      endTime: exception.endTime ?? schedule.endTime,
      location: exception.location ?? schedule.location,
      status: "scheduled",
    });
  }

  if (values.length === 0) {
    return { created: 0, requested: 0 };
  }

  const inserted = await db
    .insert(trainingSessions)
    .values(values)
    .onConflictDoNothing({
      target: [trainingSessions.academyId, trainingSessions.scheduleId, trainingSessions.sessionDate],
    })
    .returning({ id: trainingSessions.id });

  return { created: inserted.length, requested: values.length };
}
