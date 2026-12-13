import { z } from 'zod';

export const TICKS_PER_SECOND = 240000;

export const OpaqueIdSchema = z.string().min(1).max(96).regex(/^[\w.:-]+$/);

export const TargetSchema = z.object({
  projectId: OpaqueIdSchema,
  workId: OpaqueIdSchema,
  branchId: OpaqueIdSchema,
});

export const RootAddressSchema = z.object({
  kind: z.literal('root'),
  sessionId: OpaqueIdSchema,
});

export const ChildAddressSchema = z.object({
  kind: z.literal('child'),
  rootSessionId: OpaqueIdSchema,
  parentSessionId: OpaqueIdSchema,
  childSessionId: OpaqueIdSchema,
  mode: z.string().min(1).max(48),
});

export const AddressSchema = z.discriminatedUnion('kind', [
  RootAddressSchema,
  ChildAddressSchema,
]);

export const WorkModeSchema = z.enum(['auto', 'discuss', 'plan', 'produce']);
export const ExecutionModeSchema = z.enum(['single', 'delegate', 'team']);

export const StageSchema = z.object({
  width: z.number().int().min(16).max(7680).default(1080),
  height: z.number().int().min(16).max(7680).default(1920),
  fps: z.tuple([z.number().int().positive(), z.number().int().positive()]).default([30, 1]),
  ticksPerSecond: z.number().int().positive().default(TICKS_PER_SECOND),
  audioHz: z.number().int().positive().default(48000),
});

export const TransformSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  scaleX: z.number().default(1),
  scaleY: z.number().default(1),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
});

export const KeyframeSchema = z.object({
  id: OpaqueIdSchema,
  at: z.number().int().min(0),
  property: z.string().min(1).max(48),
  value: z.union([z.number(), z.string()]),
  easing: z.string().min(1).max(48).default('linear'),
});

export const TransitionSchema = z.object({
  id: OpaqueIdSchema,
  libraryId: z.string().min(1).max(128).optional(),
  kind: z.string().min(1).max(64),
  durationTicks: z.number().int().min(0),
});

export const ClipSchema = z.object({
  id: OpaqueIdSchema,
  assetId: z.string().min(1).max(128),
  assetRevision: z.string().min(1).max(96).optional(),
  label: z.string().max(160).optional(),
  kind: z.enum(['video', 'image', 'audio', 'code']).default('video'),
  at: z.number().int().min(0),
  in: z.number().int().min(0).default(0),
  duration: z.number().int().positive(),
  volume: z.number().min(0).max(4).default(1),
  transform: TransformSchema.optional(),
  keyframes: z.array(KeyframeSchema).optional(),
  transitionIn: TransitionSchema.optional(),
  transitionOut: TransitionSchema.optional(),
  codeRef: z.object({
    entry: z.string().min(1).max(200),
    revision: z.string().min(1).max(96),
    params: z.record(z.unknown()).default({}),
  }).optional(),
});

export const TrackSchema = z.object({
  id: OpaqueIdSchema,
  name: z.string().min(1).max(80).default('Track'),
  kind: z.enum(['video', 'audio', 'subtitle', 'overlay']),
  locked: z.boolean().default(false),
  muted: z.boolean().default(false),
  clips: z.array(ClipSchema).default([]),
});

export const SubtitleSchema = z.object({
  id: OpaqueIdSchema,
  trackId: OpaqueIdSchema.default('sub1'),
  at: z.number().int().min(0),
  duration: z.number().int().positive(),
  text: z.string().max(1000),
  style: z.record(z.unknown()).optional(),
});

export const WorkDocumentSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  workId: OpaqueIdSchema,
  title: z.string().min(1).max(160).default('Untitled Work'),
  kind: z.enum(['timeline', 'code', 'html']).default('timeline'),
  stage: StageSchema.default({
    width: 1080,
    height: 1920,
    fps: [30, 1],
    ticksPerSecond: TICKS_PER_SECOND,
    audioHz: 48000,
  }),
  tracks: z.array(TrackSchema).default([]),
  subtitles: z.array(SubtitleSchema).default([]),
  htmlSource: z.object({
    entry: z.string().min(1).max(240),
    revision: z.string().min(1).max(96),
    assetRefs: z.array(z.string()).default([]),
  }).optional(),
});

export const EditOpSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('insertClip'),
    trackId: OpaqueIdSchema,
    clip: ClipSchema,
  }),
  z.object({
    type: z.literal('deleteClip'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
  }),
  z.object({
    type: z.literal('moveClip'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    at: z.number().int().min(0),
    targetTrackId: OpaqueIdSchema.optional(),
  }),
  z.object({
    type: z.literal('trimClip'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    in: z.number().int().min(0).optional(),
    duration: z.number().int().positive(),
    at: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal('splitClip'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    splitAt: z.number().int().positive(),
    newClipId: OpaqueIdSchema.optional(),
  }),
  z.object({
    type: z.literal('replaceAsset'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    assetId: z.string().min(1).max(128),
    assetRevision: z.string().min(1).max(96).optional(),
    label: z.string().max(160).optional(),
  }),
  z.object({
    type: z.literal('setTransform'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    transform: TransformSchema.partial(),
  }),
  z.object({
    type: z.literal('setKeyframe'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    keyframe: KeyframeSchema,
  }),
  z.object({
    type: z.literal('setSubtitle'),
    subtitle: SubtitleSchema,
    remove: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('setVolume'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    volume: z.number().min(0).max(4),
  }),
  z.object({
    type: z.literal('setTransition'),
    trackId: OpaqueIdSchema,
    clipId: OpaqueIdSchema,
    edge: z.enum(['in', 'out']).default('in'),
    transition: TransitionSchema.nullable(),
  }),
  z.object({
    type: z.literal('setTrackLock'),
    trackId: OpaqueIdSchema,
    locked: z.boolean(),
  }),
]);

export const EditRequestSchema = z.object({
  opId: OpaqueIdSchema,
  target: TargetSchema,
  baseRevision: OpaqueIdSchema,
  ops: z.array(EditOpSchema).min(1).max(200),
});

export const CandidateSchema = z.object({
  id: OpaqueIdSchema,
  target: TargetSchema,
  baseRevision: OpaqueIdSchema,
  revision: OpaqueIdSchema,
  artifactIds: z.array(OpaqueIdSchema).default([]),
  status: z.enum(['pending', 'accepted', 'rejected', 'superseded']).default('pending'),
  summary: z.string().max(500).default(''),
  createdBy: z.enum(['user', 'agent', 'subagent']).default('agent'),
  createdAt: z.string().min(1),
  ops: z.array(EditOpSchema).default([]),
});

export const AssignmentSchema = z.object({
  id: OpaqueIdSchema,
  leadSessionId: OpaqueIdSchema,
  teamTaskId: OpaqueIdSchema.optional(),
  address: AddressSchema.optional(),
  batchId: OpaqueIdSchema.optional(),
  target: TargetSchema,
  attemptId: OpaqueIdSchema,
  allowedObjectIds: z.array(OpaqueIdSchema).default([]),
});

export const ResultEventSchema = z.object({
  eventId: OpaqueIdSchema,
  streamId: OpaqueIdSchema,
  seq: z.number().int().min(0),
  correlationId: OpaqueIdSchema,
  kind: z.string().min(1).max(64),
  resourceId: OpaqueIdSchema,
  revision: OpaqueIdSchema.optional(),
  payload: z.unknown(),
});

export const LibraryItemSchema = z.object({
  id: z.string().min(1).max(128),
  source: z.string().min(1).max(64),
  version: z.string().min(1).max(48).default('1.0.0'),
  digest: z.string().max(128).optional(),
  category: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  license: z.string().min(1).max(80).default('MIT'),
  offline: z.boolean().default(true),
  previewRef: z.string().max(260).optional(),
  assetRef: z.string().max(260).optional(),
});
