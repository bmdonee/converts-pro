export type ToolCategory = 'images' | 'pdf' | 'documents' | 'ocr';

export type JobState =
  | 'created'
  | 'uploading'
  | 'uploaded'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type ErrorCode =
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'INVALID_FILE_SIGNATURE'
  | 'QUOTA_EXCEEDED'
  | 'JOB_NOT_FOUND'
  | 'JOB_EXPIRED'
  | 'PROCESSING_FAILED'
  | 'RATE_LIMITED'
  | 'NETWORK_OR_CORS_BLOCKED';

export interface ApiEnvelope<T> {
  requestId: string;
  data: T;
}

export interface ApiErrorDetail {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  requestId: string;
  error: ApiErrorDetail;
}

export class FileConvertApiError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly requestId?: string;
  public readonly details?: Record<string, unknown>;

  constructor(params: {
    code: ErrorCode;
    message: string;
    statusCode?: number;
    requestId?: string;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = 'FileConvertApiError';
    this.code = params.code;
    this.statusCode = params.statusCode ?? 400;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export interface GuestSessionResponse {
  sessionId: string;
  actorType: 'guest';
  expiresAt: string;
  token?: string;
}

export interface InitiateUploadRequest {
  toolId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
}

export interface InitiateUploadResponse {
  uploadId: string;
  presignedPutUrl: string;
  requiredHeaders: Record<string, string>;
  expiresAt: string;
}

export interface CompleteUploadRequest {
  etag?: string;
  sizeBytes: number;
}

export interface CompleteUploadResponse {
  uploadId: string;
  status: 'uploaded';
  sizeBytes: number;
  etag: string;
  expiresAt: string;
}

export type OcrLanguageCode = 'eng' | 'ara' | 'eng+ara';

export type ToolSettings = {
  backgroundColor?: string;
  quality?: number;
  width?: number;
  height?: number;
  scalePercent?: number;
  lockAspectRatio?: boolean;
  fit?: 'inside' | 'cover' | 'contain' | 'fill';
  pageSize?: 'A4' | 'LETTER' | 'FIT';
  orientation?: 'AUTO' | 'PORTRAIT' | 'LANDSCAPE';
  margin?: 'NONE' | 'SMALL' | 'NORMAL';
  pageRangeMode?: 'ALL' | 'CUSTOM' | 'INDIVIDUAL';
  pageRanges?: string;
  dpi?: 150 | 300;
  language?: OcrLanguageCode;
  stripMetadata?: boolean;
  // v1.3 Expansion settings
  cropAspectRatio?: 'FREE' | '1:1' | '16:9' | '4:3' | '3:2';
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
  rotationAngle?: 90 | 180 | 270;
  flipDirection?: 'horizontal' | 'vertical' | 'both';
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkPosition?: 'center' | 'bottom-right' | 'top-right' | 'tiled';
  metadataAction?: 'view-and-strip' | 'strip-only';
  base64Mode?: 'encode' | 'decode';
  base64Input?: string;
  faviconSizes?: string;
  compressionLevel?: 'balanced' | 'strong';
  pageOrder?: string;
  deletePages?: string;
  pageNumberPosition?: 'bottom-center' | 'bottom-right' | 'top-right';
  startPageNumber?: number;
  pdfPassword?: string;
  // Stage 1 v1.3 settings
  svgWidth?: number;
  tiffPageMode?: 'FIRST' | 'ALL';
  filterMode?: 'grayscale' | 'bw-threshold';
  bwThreshold?: number;
  csvHasHeader?: boolean;
  jsonIndent?: 2 | 4;
  // Stage 2 v1.3 settings
  signatureMode?: 'type' | 'draw';
  signatureText?: string;
  signatureDataUrl?: string;
  signaturePage?: number;
  signaturePosition?: 'bottom-right' | 'bottom-left' | 'bottom-center';
  cropMarginTop?: number;
  cropMarginBottom?: number;
  cropMarginLeft?: number;
  cropMarginRight?: number;
};

export interface CreateShareLinkRequest {
  jobId: string;
  outputId?: string;
  archive?: boolean;
}

export interface ShareLinkResponse {
  shareId: string;
  token: string;
  shareUrl: string;
  filename: string;
  expiresAt: string;
}

export interface RedeemShareResponse {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  expiresAt: string;
  downloadUrl: string;
}

export interface WorkflowStepInput {
  toolId: string;
  settings?: ToolSettings;
}

export interface CreateWorkflowRequest {
  uploadIds: string[];
  steps: WorkflowStepInput[];
}

export interface WorkflowStepStatusItem {
  stepOrder: number;
  toolId: string;
  toolTitle: string;
  childJobId?: string | null;
  status: JobState;
  errorCode?: ErrorCode | null;
}

export interface WorkflowStatusResponse {
  workflowId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'expired';
  currentStep: number;
  totalSteps: number;
  steps: WorkflowStepStatusItem[];
  finalJob?: JobStatusResponse | null;
  errorCode?: ErrorCode | null;
  errorMessage?: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface CreateJobRequest {
  toolId: string;
  uploadIds?: string[];
  sourceJobOutputId?: string;
  settings: ToolSettings;
  idempotencyKey: string;
}

export interface CreateJobResponse {
  jobId: string;
  status: JobState;
  stage: string;
  expiresAt: string;
}

export interface JobOutputItem {
  outputId: string;
  uploadId?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sequenceOrder: number;
  isArchive: boolean;
  dimensions?: {
    width: number;
    height: number;
  };
}

export interface JobInputSummaryItem {
  uploadId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sequenceOrder: number;
}

export interface JobStatusResponse {
  jobId: string;
  toolId: string;
  status: JobState;
  stage: string;
  progress: number | null;
  createdAt: string;
  expiresAt: string;
  originalTotalBytes: number;
  inputSummary: JobInputSummaryItem[];
  outputs: JobOutputItem[];
  archiveOutput?: JobOutputItem;
  extractedText?: string;
  errorCode?: ErrorCode;
  errorMessage?: string;
  isMockResult?: boolean;
}

export interface DownloadUrlResponse {
  downloadUrl: string;
  expiresAt: string;
  filename: string;
  isMock?: boolean;
  mockContent?: string;
}

export interface DeleteJobResponse {
  jobId: string;
  status: 'cancelled' | 'expired';
  deletedAt: string;
}

export interface UsageResponse {
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  actorType: 'guest' | 'user';
  jobsUsed: number;
  dailyJobsLimit: number;
  bytesUsed: number;
  dailyBytesLimit: number;
  maxFileBytes: number;
  maxBatchTotalBytes?: number;
  maxPdfPages?: number;
  ocrMaxPages?: number;
  unitsUsed?: number;
  dailyUnitsLimit?: number;
  unitsRemaining?: number;
  activeJobsCount: number;
  concurrencyLimit: number;
  resetAt: string;
}

export interface MeResponse {
  authenticated: boolean;
  actorType: 'guest' | 'user';
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  role?: 'user' | 'admin';
  email?: string;
  firstName?: string;
  lastName?: string;
  company?: string | null;
  countryCode?: string;
  mobileNumber?: string;
  authProvider?: 'email' | 'google';
  defaultStripMetadata: boolean;
  isMockAuth?: boolean;
}

export interface AuthRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  company?: string | null;
  countryCode: string;
  mobileNumber: string;
  email: string;
  password: string;
}

export interface UpdateProfileRequest {
  firstName: string;
  lastName: string;
  company?: string | null;
  countryCode: string;
  mobileNumber: string;
}

export interface AuthResponse {
  authenticated: boolean;
  requiresLogin?: boolean;
  requiresOtpVerification?: boolean;
  cooldownSeconds?: number;
  resendsRemaining?: number;
  devOtpCode?: string;
  email: string;
  planId: 'FREE';
  isMockAuth: boolean;
}

export interface VerifyOtpResponse {
  verified: boolean;
  email: string;
  message: string;
}

export interface ResendOtpResponse {
  sent: boolean;
  alreadyVerified?: boolean;
  resendsUsed?: number;
  resendsRemaining: number;
  cooldownSeconds: number;
  message: string;
  devOtpCode?: string;
}

export interface ForgotPasswordResponse {
  sent: boolean;
  message: string;
  devResetUrl?: string;
}

export interface ResetPasswordResponse {
  reset: boolean;
  message: string;
}

export interface RecentJobHistoryItem {
  jobId: string;
  toolId: string;
  toolTitle: string;
  status: JobState;
  createdAt: string;
  expiresAt: string;
  originalTotalBytes: number;
  outputCount: number;
}

export interface FileConvertApi {
  readonly mode: 'mock' | 'live';
  ensureGuestSession(): Promise<GuestSessionResponse>;
  initiateUpload(req: InitiateUploadRequest): Promise<InitiateUploadResponse>;
  uploadToPresignedUrl(
    presignedPutUrl: string,
    file: File | Blob,
    requiredHeaders: Record<string, string>,
    onProgress?: (percent: number) => void,
  ): Promise<{etag: string}>;
  completeUpload(uploadId: string, req: CompleteUploadRequest): Promise<CompleteUploadResponse>;
  createJob(req: CreateJobRequest): Promise<CreateJobResponse>;
  getJob(jobId: string): Promise<JobStatusResponse>;
  getDownloadUrl(jobId: string, options: {outputId?: string; archive?: boolean}): Promise<DownloadUrlResponse>;
  deleteJob(jobId: string): Promise<DeleteJobResponse>;
  getUsage(): Promise<UsageResponse>;
  getMe(): Promise<MeResponse>;
  getRecentJobs(): Promise<RecentJobHistoryItem[]>;
  mockLogin?(req: AuthRequest): Promise<AuthResponse>;
  mockRegister?(req: RegisterRequest): Promise<AuthResponse>;
  mockLogout?(): Promise<void>;
  updatePreferences?(prefs: {defaultStripMetadata: boolean}): Promise<MeResponse>;
  updateProfile?(req: UpdateProfileRequest): Promise<MeResponse>;
  forgotPassword?(email: string): Promise<ForgotPasswordResponse>;
  resetPassword?(token: string, password: string): Promise<ResetPasswordResponse>;
  verifyOtp?(email: string, otpCode: string): Promise<VerifyOtpResponse>;
  resendOtp?(email: string): Promise<ResendOtpResponse>;
}
