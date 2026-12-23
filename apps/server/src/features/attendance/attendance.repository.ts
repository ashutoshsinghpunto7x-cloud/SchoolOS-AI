import { Attendance, IAttendance, AttendanceStatus } from './attendance.model';
import { eq } from '../../lib/mongo-eq';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface UpsertAttendanceData {
  studentId: string;
  schoolId: string;
  class: string;
  section: string;
  date: string;
  status: AttendanceStatus;
  note?: string;
  markedById: string;
  markedByName: string;
  markedAt: Date;
}

export interface FindAttendanceOptions {
  page?: number;
  limit?: number;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  class?: string;
  section?: string;
  status?: AttendanceStatus;
  studentId?: string;
  search?: string;
}

export interface PaginatedAttendance {
  records: IAttendance[];
  total: number;
  page: number;
  limit: number;
}

export interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  half_day: number;
  leave_approved: number;
  attendanceRate: number;   // 0–100
}

// ── Repository ────────────────────────────────────────────────────────────────

export const attendanceRepository = {
  /**
   * Upsert: if a record exists for (schoolId, studentId, date) update it;
   * otherwise create. This ensures idempotency for the bulk submit workflow.
   */
  async upsert(data: UpsertAttendanceData): Promise<IAttendance> {
    return Attendance.findOneAndUpdate(
      { schoolId: data.schoolId, studentId: eq(data.studentId), date: eq(data.date), isDeleted: false },
      {
        $set: {
          class:        data.class,
          section:      data.section,
          status:       data.status,
          note:         data.note,
          markedById:   data.markedById,
          markedByName: data.markedByName,
          markedAt:     data.markedAt,
        },
        $setOnInsert: {
          schoolId:  data.schoolId,
          studentId: data.studentId,
          date:      data.date,
          isDeleted: false,
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean<IAttendance>() as unknown as IAttendance;
  },

  /**
   * Bulk upsert — one `bulkWrite` round trip instead of N separate
   * `findOneAndUpdate` calls fired via `Promise.all`. The old approach sent
   * N concurrent operations to MongoDB per request (N = roster size, up to
   * 200 per `bulkAttendanceSchema`), which is what made 100 concurrent
   * teachers submitting attendance multiply into thousands of simultaneous
   * driver-level operations competing for the connection pool
   * (`maxPoolSize: 50` in config/database.ts) — a real, measured contributor
   * to save latency under load (see performance/CERTIFICATION.md finding
   * #5). `bulkWrite` batches all N upserts into a single wire operation.
   * `ordered: false` lets independent per-student upserts (different unique
   * keys) complete even if one somehow fails, instead of aborting the rest.
   */
  async bulkUpsert(records: UpsertAttendanceData[]): Promise<IAttendance[]> {
    if (records.length === 0) return [];

    await Attendance.bulkWrite(
      records.map((r) => ({
        updateOne: {
          filter: { schoolId: r.schoolId, studentId: r.studentId, date: r.date, isDeleted: false },
          update: {
            $set: {
              class: r.class, section: r.section, status: r.status, note: r.note,
              markedById: r.markedById, markedByName: r.markedByName, markedAt: r.markedAt,
            },
            $setOnInsert: { schoolId: r.schoolId, studentId: r.studentId, date: r.date, isDeleted: false },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );

    // bulkWrite doesn't return the written documents — re-fetch by the same
    // keys just upserted, one indexed query covering all of them (still just
    // 2 total round trips for the whole batch, down from N+1).
    const studentIds = records.map((r) => r.studentId);
    const schoolId = records[0].schoolId;
    const date = records[0].date;
    const written = await Attendance.find({ schoolId, studentId: { $in: studentIds.map(String) }, date: eq(date), isDeleted: false }).lean<IAttendance[]>();
    const byStudentId = new Map(written.map((doc) => [doc.studentId, doc]));
    return records.map((r) => byStudentId.get(r.studentId)).filter((doc): doc is IAttendance => !!doc);
  },

  async findById(id: string, schoolId: string): Promise<IAttendance | null> {
    return Attendance.findOne({ _id: id, schoolId, isDeleted: false }).lean<IAttendance>();
  },

  async findByStudentAndDate(schoolId: string, studentId: string, date: string): Promise<IAttendance | null> {
    return Attendance.findOne({ schoolId, studentId, date, isDeleted: false }).lean<IAttendance>();
  },

  async update(
    id: string,
    schoolId: string,
    data: { status?: AttendanceStatus; note?: string },
  ): Promise<IAttendance | null> {
    return Attendance.findOneAndUpdate(
      { _id: eq(id), schoolId, isDeleted: false },
      { $set: data },
      { new: true, runValidators: true }
    ).lean<IAttendance>();
  },

  async softDelete(id: string, schoolId: string, deletedBy: string): Promise<boolean> {
    const result = await Attendance.updateOne(
      { _id: id, schoolId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date(), deletedBy } }
    );
    return result.modifiedCount > 0;
  },

  /** All records for a class+section on a specific date. */
  async findByClassDate(
    schoolId: string,
    cls: string,
    section: string,
    date: string,
  ): Promise<IAttendance[]> {
    return Attendance.find({ schoolId, class: cls, section, date, isDeleted: false })
      .sort({ markedAt: 1 })
      .lean<IAttendance[]>();
  },

  /** Full attendance history for one student with pagination. */
  async findByStudent(
    schoolId: string,
    studentId: string,
    opts: { page: number; limit: number; dateFrom?: string; dateTo?: string; status?: AttendanceStatus },
  ): Promise<PaginatedAttendance> {
    const page  = Math.max(1, opts.page);
    const limit = Math.min(400, Math.max(1, opts.limit));
    const skip  = (page - 1) * limit;

    const query: Record<string, unknown> = { schoolId, studentId, isDeleted: false };
    if (opts.dateFrom || opts.dateTo) {
      const dateRange: Record<string, string> = {};
      if (opts.dateFrom) dateRange.$gte = opts.dateFrom;
      if (opts.dateTo)   dateRange.$lte = opts.dateTo;
      query.date = dateRange;
    }
    if (opts.status) query.status = opts.status;

    const [records, total] = await Promise.all([
      Attendance.find(query).sort({ date: -1 }).skip(skip).limit(limit).lean<IAttendance[]>(),
      Attendance.countDocuments(query),
    ]);

    return { records, total, page, limit };
  },

  /** Paginated list with full filter support. */
  async findAll(
    schoolId: string,
    opts: FindAttendanceOptions,
  ): Promise<PaginatedAttendance> {
    const page  = Math.max(1, opts.page ?? 1);
    const limit = Math.min(500, Math.max(1, opts.limit ?? 50));
    const skip  = (page - 1) * limit;

    const query: Record<string, unknown> = { schoolId, isDeleted: false };

    if (opts.date) {
      query.date = opts.date;
    } else if (opts.dateFrom || opts.dateTo) {
      const dateRange: Record<string, string> = {};
      if (opts.dateFrom) dateRange.$gte = opts.dateFrom;
      if (opts.dateTo)   dateRange.$lte = opts.dateTo;
      query.date = dateRange;
    }
    if (opts.class)     query.class   = opts.class;
    if (opts.section)   query.section = opts.section;
    if (opts.status)    query.status  = opts.status;
    if (opts.studentId) query.studentId = opts.studentId;

    const [records, total] = await Promise.all([
      Attendance.find(query).sort({ date: -1, class: 1, section: 1 }).skip(skip).limit(limit).lean<IAttendance[]>(),
      Attendance.countDocuments(query),
    ]);

    return { records, total, page, limit };
  },

  /** Aggregate counts for summary stats. */
  /** The student's earliest attendance date in the range (YYYY-MM-DD), if any. */
  async firstDateFor(schoolId: string, studentId: string, dateFrom?: string, dateTo?: string): Promise<string | undefined> {
    const match: Record<string, unknown> = { schoolId, studentId, isDeleted: false };
    if (dateFrom || dateTo) {
      const range: Record<string, string> = {};
      if (dateFrom) range.$gte = dateFrom;
      if (dateTo) range.$lte = dateTo;
      match.date = range;
    }
    const row = await Attendance.findOne(match).sort({ date: 1 }).select('date').lean<{ date: string }>();
    return row?.date;
  },

  /** Days the class's register was actually taken in the range — the
   *  report card's "working days", the same for every child in the class. */
  async countClassWorkingDays(
    schoolId: string, cls: string, section: string, dateFrom?: string, dateTo?: string,
  ): Promise<number> {
    const match: Record<string, unknown> = { schoolId, class: cls, section, isDeleted: false };
    if (dateFrom || dateTo) {
      const range: Record<string, string> = {};
      if (dateFrom) range.$gte = dateFrom;
      if (dateTo) range.$lte = dateTo;
      match.date = range;
    }
    const days = await Attendance.distinct('date', match);
    return days.length;
  },

  async getSummary(
    schoolId: string,
    opts: { studentId?: string; class?: string; section?: string; dateFrom?: string; dateTo?: string },
  ): Promise<AttendanceSummary> {
    const match: Record<string, unknown> = { schoolId, isDeleted: false };

    if (opts.studentId) match.studentId = opts.studentId;
    if (opts.class)     match.class     = opts.class;
    if (opts.section)   match.section   = opts.section;
    if (opts.dateFrom || opts.dateTo) {
      const dateRange: Record<string, string> = {};
      if (opts.dateFrom) dateRange.$gte = opts.dateFrom;
      if (opts.dateTo)   dateRange.$lte = opts.dateTo;
      match.date = dateRange;
    }

    const agg = await Attendance.aggregate<{ _id: string; count: number }>([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const counts: Record<string, number> = {};
    for (const row of agg) counts[row._id] = row.count;

    const present       = counts.present        ?? 0;
    const absent        = counts.absent          ?? 0;
    const late          = counts.late            ?? 0;
    const half_day      = counts.half_day        ?? 0;
    const leave_approved= counts.leave_approved  ?? 0;
    const total         = present + absent + late + half_day + leave_approved;
    const attendanceRate= total > 0 ? Math.round(((present + late + half_day) / total) * 100) : 0;

    return { total, present, absent, late, half_day, leave_approved, attendanceRate };
  },

  /** All 'absent' records for a date, optionally narrowed to a class/section —
   *  unpaginated (used to build the notification recipient list, where a
   *  partial page would silently under-notify). */
  async findAbsentees(
    schoolId: string,
    date: string,
    cls?: string,
    section?: string,
  ): Promise<IAttendance[]> {
    const query: Record<string, unknown> = { schoolId, date, status: 'absent', isDeleted: false };
    if (cls) query.class = cls;
    if (section) query.section = section;
    return Attendance.find(query).lean<IAttendance[]>();
  },

  /** Today's date in YYYY-MM-DD, in IST — independent of the server host's timezone. */
  todayString(): string {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  },

  /** YYYY-MM-DD, `n` days before today, in IST — for windows like "last 7 days"
   *  that must line up with todayString() (no DST in India, so a plain day
   *  shift is safe even though it's computed via the host's local clock). */
  daysAgoString(n: number): string {
    const d = new Date(`${this.todayString()}T00:00:00+05:30`);
    d.setDate(d.getDate() - n);
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  },

  /** Per-class attendance rate for a single date — used to find the highest/lowest
   * attendance class (Principal Assistant, class-wise attendance widgets). */
  async getClassBreakdown(
    schoolId: string,
    date: string,
  ): Promise<{ class: string; section: string; total: number; present: number; attendanceRate: number }[]> {
    const agg = await Attendance.aggregate<{
      _id: { class: string; section: string; status: string };
      count: number;
    }>([
      { $match: { schoolId, date, isDeleted: false } },
      { $group: { _id: { class: '$class', section: '$section', status: '$status' }, count: { $sum: 1 } } },
    ]);

    const byClass = new Map<string, { class: string; section: string; total: number; present: number }>();
    for (const row of agg) {
      const key = `${row._id.class}::${row._id.section}`;
      const entry = byClass.get(key) ?? { class: row._id.class, section: row._id.section, total: 0, present: 0 };
      entry.total += row.count;
      if (row._id.status === 'present' || row._id.status === 'late' || row._id.status === 'half_day') {
        entry.present += row.count;
      }
      byClass.set(key, entry);
    }

    return Array.from(byClass.values()).map((entry) => ({
      ...entry,
      attendanceRate: entry.total > 0 ? Math.round((entry.present / entry.total) * 100) : 0,
    }));
  },

  /** Students whose attendance rate over a date range falls below a threshold —
   * used for "students below 75% attendance" (Principal Assistant). */
  async getStudentsBelowThreshold(
    schoolId: string,
    opts: { dateFrom: string; dateTo: string; thresholdPercent: number },
  ): Promise<{ studentId: string; class: string; section: string; total: number; present: number; attendanceRate: number }[]> {
    const agg = await Attendance.aggregate<{
      _id: string;
      class: string;
      section: string;
      total: number;
      present: number;
    }>([
      { $match: { schoolId, isDeleted: false, date: { $gte: opts.dateFrom, $lte: opts.dateTo } } },
      { $sort: { date: -1 } },
      {
        $group: {
          _id: '$studentId',
          class: { $first: '$class' },
          section: { $first: '$section' },
          total: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $in: ['$status', ['present', 'late', 'half_day']] }, 1, 0] },
          },
        },
      },
    ]);

    return agg
      .map((row) => ({
        studentId: row._id,
        class: row.class,
        section: row.section,
        total: row.total,
        present: row.present,
        attendanceRate: row.total > 0 ? Math.round((row.present / row.total) * 100) : 0,
      }))
      .filter((row) => row.attendanceRate < opts.thresholdPercent);
  },
};
