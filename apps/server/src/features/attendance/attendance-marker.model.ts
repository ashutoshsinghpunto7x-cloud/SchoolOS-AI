import mongoose, { Document, Schema } from 'mongoose';

/**
 * A teacher the principal appointed to mark one class's attendance for a day
 * or a run of days (the class teacher is away, nobody covers the first
 * period, or the class has no class teacher). Dates are IST calendar days.
 */
export interface IAttendanceMarker extends Document {
  schoolId: string;
  class: string;
  section: string;
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;   // YYYY-MM-DD
  teacherId: string;
  teacherName: string;
  note?: string;
  appointedBy: string;
  appointedByUserId: string;
  revokedAt?: Date;
  revokedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceMarkerSchema = new Schema<IAttendanceMarker>(
  {
    schoolId:          { type: String, required: true },
    class:             { type: String, required: true, trim: true },
    section:           { type: String, required: true, trim: true },
    dateFrom:          { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    dateTo:            { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    teacherId:         { type: String, required: true },
    teacherName:       { type: String, required: true, trim: true },
    note:              { type: String, trim: true, maxlength: 300 },
    appointedBy:       { type: String, required: true },
    appointedByUserId: { type: String, required: true },
    revokedAt:         { type: Date },
    revokedBy:         { type: String },
  },
  { timestamps: true, versionKey: false },
);

attendanceMarkerSchema.index({ schoolId: 1, dateFrom: 1, dateTo: 1 });
attendanceMarkerSchema.index({ schoolId: 1, teacherId: 1, dateTo: 1 });

export const AttendanceMarker = mongoose.model<IAttendanceMarker>('AttendanceMarker', attendanceMarkerSchema);
