import mongoose from 'mongoose';

const serverInfoSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 100 },
    name: { type: String, default: null, trim: true, maxlength: 140 },
    location: { type: String, default: null, trim: true, maxlength: 140 },
  },
  { _id: false }
);

const measurementMetadataSchema = new mongoose.Schema(
  {
    downloadStreams: { type: Number, default: null, min: 1, max: 16 },
    uploadStreams: { type: Number, default: null, min: 1, max: 16 },
    pingSamples: { type: Number, default: null, min: 1, max: 100 },
    selectionMode: { type: String, enum: ['auto', 'manual', null], default: null },
  },
  { _id: false }
);

const speedTestResultSchema = new mongoose.Schema(
  {
    testId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      unique: true,
      index: true,
    },
    downloadMbps: {
      type: Number,
      required: true,
      min: 0,
      max: 100000,
    },
    uploadMbps: {
      type: Number,
      required: true,
      min: 0,
      max: 100000,
    },
    pingMs: {
      type: Number,
      required: true,
      min: 0,
      max: 60000,
    },
    jitterMs: {
      type: Number,
      required: true,
      min: 0,
      max: 60000,
    },
    packetLossPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    packetLossStatus: {
      type: String,
      enum: ['measured', 'unavailable'],
      default: 'unavailable',
    },
    peakDownloadMbps: {
      type: Number,
      default: null,
      min: 0,
      max: 100000,
    },
    peakUploadMbps: {
      type: Number,
      default: null,
      min: 0,
      max: 100000,
    },
    durationMs: {
      type: Number,
      required: true,
      min: 0,
      max: 600000,
    },
    server: {
      type: serverInfoSchema,
      required: true,
    },
    protocol: {
      type: String,
      enum: ['HTTP'],
      default: 'HTTP',
    },
    uploadByteSource: {
      type: String,
      enum: ['server-confirmed', 'mixed', 'client-measured', 'unknown'],
      default: 'unknown',
    },
    metadata: {
      type: measurementMetadataSchema,
      default: () => ({}),
    },
    testedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    strict: true,
    versionKey: false,
  }
);

export function serializeSpeedTestResult(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(plain._id ?? plain.id),
    testId: plain.testId,
    downloadMbps: plain.downloadMbps,
    uploadMbps: plain.uploadMbps,
    pingMs: plain.pingMs,
    jitterMs: plain.jitterMs,
    packetLossPercent: plain.packetLossPercent ?? null,
    packetLossStatus: plain.packetLossStatus || 'unavailable',
    peakDownloadMbps: plain.peakDownloadMbps ?? null,
    peakUploadMbps: plain.peakUploadMbps ?? null,
    durationMs: plain.durationMs,
    server: {
      id: plain.server?.id || 'unknown',
      name: plain.server?.name ?? null,
      location: plain.server?.location ?? null,
    },
    protocol: plain.protocol || 'HTTP',
    uploadByteSource: plain.uploadByteSource || 'unknown',
    metadata: {
      downloadStreams: plain.metadata?.downloadStreams ?? null,
      uploadStreams: plain.metadata?.uploadStreams ?? null,
      pingSamples: plain.metadata?.pingSamples ?? null,
      selectionMode: plain.metadata?.selectionMode ?? null,
    },
    testedAt: plain.testedAt instanceof Date ? plain.testedAt.toISOString() : plain.testedAt,
    createdAt: plain.createdAt instanceof Date ? plain.createdAt.toISOString() : plain.createdAt,
  };
}

export const SpeedTestResult =
  mongoose.models.SpeedTestResult || mongoose.model('SpeedTestResult', speedTestResultSchema);
