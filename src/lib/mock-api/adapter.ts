import {DEFAULT_LIMITS} from '@/config/limits';
import {getToolById, isToolEnabled} from '@/config/tools';
import {
  type AuthRequest,
  type AuthResponse,
  type ForgotPasswordResponse,
  type RegisterRequest,
  type ResendOtpResponse,
  type ResetPasswordResponse,
  type UpdateProfileRequest,
  type VerifyOtpResponse,
  type CompleteUploadRequest,
  type CompleteUploadResponse,
  type CreateJobRequest,
  type CreateJobResponse,
  type DeleteJobResponse,
  type DownloadUrlResponse,
  type FileConvertApi,
  FileConvertApiError,
  type GuestSessionResponse,
  type InitiateUploadRequest,
  type InitiateUploadResponse,
  type JobInputSummaryItem,
  type JobOutputItem,
  type JobStatusResponse,
  type MeResponse,
  type RecentJobHistoryItem,
  type UsageResponse,
} from '@/contracts/api';
import {buildMockOutputsForTool, MOCK_DEMO_LABEL} from '@/lib/mock-api/fixtures';
import {validateSingleFileForTool} from '@/lib/tool-validation';

interface MockUploadRecord {
  uploadId: string;
  toolId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  status: 'created' | 'uploaded' | 'deleted';
  etag: string;
  expiresAt: string;
}

interface MockJobRecord extends JobStatusResponse {
  pollCount: number;
  deletedAt?: string;
}

const ONE_HOUR_MS = DEFAULT_LIMITS.retentionSeconds * 1000;

function nextUtcMidnightIso(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  return next.toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export class MockApiAdapter implements FileConvertApi {
  public readonly mode = 'mock' as const;

  private uploads = new Map<string, MockUploadRecord>();
  private jobs = new Map<string, MockJobRecord>();
  private outputToUploadIndex = new Map<string, {jobId: string; output: JobOutputItem}>();
  private idempotencyMap = new Map<string, string>();

  private guestSession: GuestSessionResponse | null = null;
  private authUser: {
    email: string;
    firstName?: string;
    lastName?: string;
    company?: string | null;
    countryCode?: string;
    mobileNumber?: string;
  } | null = null;
  private defaultStripMetadata = true;
  private jobsUsed = 1; // Realistic initial demo state: 1 of 5 used
  private bytesUsed = 1_450_000;

  constructor() {
    this.seedInitialHistory();
  }

  private seedInitialHistory(): void {
    const now = Date.now();
    const activeExpiry = new Date(now + 47 * 60 * 1000).toISOString();
    const expiredAt = new Date(now - 25 * 60 * 1000).toISOString();

    const activeJobId = 'job_demo_active_1';
    const activeOutput: JobOutputItem = {
      outputId: 'out_demo_active_1',
      uploadId: 'upl_demo_out_1',
      filename: 'product-hero-compressed.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 420_500,
      sequenceOrder: 1,
      isArchive: false,
      dimensions: {width: 1920, height: 1080},
    };
    this.uploads.set('upl_demo_out_1', {
      uploadId: 'upl_demo_out_1',
      toolId: 'image-compressor',
      filename: activeOutput.filename,
      sizeBytes: activeOutput.sizeBytes,
      mimeType: activeOutput.mimeType,
      status: 'uploaded',
      etag: 'mock-etag-seed-1',
      expiresAt: activeExpiry,
    });
    const activeJob: MockJobRecord = {
      jobId: activeJobId,
      toolId: 'image-compressor',
      status: 'completed',
      stage: 'Completed',
      progress: 100,
      createdAt: new Date(now - 13 * 60 * 1000).toISOString(),
      expiresAt: activeExpiry,
      originalTotalBytes: 1_450_000,
      inputSummary: [
        {
          uploadId: 'upl_demo_in_1',
          filename: 'product-hero.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 1_450_000,
          sequenceOrder: 1,
        },
      ],
      outputs: [activeOutput],
      pollCount: 4,
      isMockResult: true,
    };
    this.jobs.set(activeJobId, activeJob);
    this.outputToUploadIndex.set(activeOutput.outputId, {jobId: activeJobId, output: activeOutput});

    const expiredJobId = 'job_demo_expired_1';
    this.jobs.set(expiredJobId, {
      jobId: expiredJobId,
      toolId: 'png-to-jpg',
      status: 'expired',
      stage: 'Expired',
      progress: 100,
      createdAt: new Date(now - 85 * 60 * 1000).toISOString(),
      expiresAt: expiredAt,
      originalTotalBytes: 980_000,
      inputSummary: [
        {
          uploadId: 'upl_demo_in_2',
          filename: 'screenshot-draft.png',
          mimeType: 'image/png',
          sizeBytes: 980_000,
          sequenceOrder: 1,
        },
      ],
      outputs: [],
      pollCount: 4,
      isMockResult: true,
    });
  }

  public async ensureGuestSession(): Promise<GuestSessionResponse> {
    if (!this.guestSession) {
      this.guestSession = {
        sessionId: makeId('gst'),
        actorType: 'guest',
        expiresAt: new Date(Date.now() + 24 * ONE_HOUR_MS).toISOString(),
        token: 'mock-guest-token',
      };
    }
    return this.guestSession;
  }

  public async initiateUpload(req: InitiateUploadRequest): Promise<InitiateUploadResponse> {
    await this.ensureGuestSession();
    const tool = getToolById(req.toolId);
    if (!tool || !isToolEnabled(tool)) {
      throw new FileConvertApiError({
        code: 'UNSUPPORTED_FORMAT',
        message: `Tool "${req.toolId}" is not available.`,
        statusCode: 400,
      });
    }

    const dailyLimit = this.authUser
      ? DEFAULT_LIMITS.registeredFreeDailyJobsLimit
      : DEFAULT_LIMITS.guestDailyJobsLimit;
    if (this.jobsUsed >= dailyLimit) {
      throw new FileConvertApiError({
        code: 'QUOTA_EXCEEDED',
        message: `Daily limit of ${dailyLimit} tasks reached. Your quota resets at ${nextUtcMidnightIso()}.`,
        statusCode: 429,
        details: {resetAt: nextUtcMidnightIso()},
      });
    }

    const validation = validateSingleFileForTool(
      {name: req.filename, size: req.sizeBytes, type: req.mimeType},
      tool,
    );
    if (!validation.valid) {
      throw new FileConvertApiError({
        code: validation.code || 'UNSUPPORTED_FORMAT',
        message: validation.reason || 'Unsupported file.',
        statusCode: 400,
      });
    }

    const uploadId = makeId('upl');
    const expiresAt = new Date(Date.now() + ONE_HOUR_MS).toISOString();

    this.uploads.set(uploadId, {
      uploadId,
      toolId: req.toolId,
      filename: req.filename,
      sizeBytes: req.sizeBytes,
      mimeType: req.mimeType,
      status: 'created',
      etag: `mock-etag-${uploadId}`,
      expiresAt,
    });

    return {
      uploadId,
      presignedPutUrl: `https://mock-r2.fileconvert.invalid/inputs/${uploadId}`,
      requiredHeaders: {'Content-Type': req.mimeType || 'application/octet-stream'},
      expiresAt,
    };
  }

  public async uploadToPresignedUrl(
    _presignedPutUrl: string,
    _file: File | Blob,
    _requiredHeaders: Record<string, string>,
    onProgress?: (percent: number) => void,
  ): Promise<{etag: string}> {
    const steps = [25, 60, 90, 100];
    for (const pct of steps) {
      await new Promise((r) => setTimeout(r, 90));
      onProgress?.(pct);
    }
    return {etag: `mock-etag-${Date.now()}`};
  }

  public async completeUpload(uploadId: string, req: CompleteUploadRequest): Promise<CompleteUploadResponse> {
    const record = this.uploads.get(uploadId);
    if (!record) {
      throw new FileConvertApiError({
        code: 'JOB_NOT_FOUND',
        message: 'Upload session not found.',
        statusCode: 404,
      });
    }

    record.status = 'uploaded';
    record.etag = req.etag || record.etag;
    return {
      uploadId: record.uploadId,
      status: 'uploaded',
      sizeBytes: record.sizeBytes,
      etag: record.etag,
      expiresAt: record.expiresAt,
    };
  }

  public async createJob(req: CreateJobRequest): Promise<CreateJobResponse> {
    await this.ensureGuestSession();
    const existingJobId = this.idempotencyMap.get(req.idempotencyKey);
    if (existingJobId && this.jobs.has(existingJobId)) {
      const existing = this.jobs.get(existingJobId)!;
      return {
        jobId: existing.jobId,
        status: existing.status,
        stage: existing.stage,
        expiresAt: existing.expiresAt,
      };
    }

    const tool = getToolById(req.toolId);
    if (!tool || !isToolEnabled(tool)) {
      throw new FileConvertApiError({
        code: 'UNSUPPORTED_FORMAT',
        message: `Tool "${req.toolId}" is disabled or unknown.`,
        statusCode: 400,
      });
    }

    const dailyLimit = this.authUser
      ? DEFAULT_LIMITS.registeredFreeDailyJobsLimit
      : DEFAULT_LIMITS.guestDailyJobsLimit;
    if (this.jobsUsed >= dailyLimit) {
      throw new FileConvertApiError({
        code: 'QUOTA_EXCEEDED',
        message: `Daily limit of ${dailyLimit} tasks reached.`,
        statusCode: 429,
      });
    }

    const inputSummary: JobInputSummaryItem[] = [];
    let originalTotalBytes = 0;

    if (req.sourceJobOutputId) {
      const chained = this.outputToUploadIndex.get(req.sourceJobOutputId);
      const parentJob = chained ? this.jobs.get(chained.jobId) : undefined;
      if (!chained || !parentJob || new Date(parentJob.expiresAt).getTime() <= Date.now() || parentJob.status === 'expired' || parentJob.status === 'cancelled') {
        throw new FileConvertApiError({
          code: 'JOB_EXPIRED',
          message: 'The previous output file has expired or been deleted. Please upload a fresh file.',
          statusCode: 410,
        });
      }
      inputSummary.push({
        uploadId: chained.output.uploadId || chained.output.outputId,
        filename: chained.output.filename,
        mimeType: chained.output.mimeType,
        sizeBytes: chained.output.sizeBytes,
        sequenceOrder: 1,
      });
      originalTotalBytes = chained.output.sizeBytes;
    } else if (req.uploadIds && req.uploadIds.length > 0) {
      req.uploadIds.forEach((uid, index) => {
        const up = this.uploads.get(uid);
        if (!up || up.status !== 'uploaded') {
          throw new FileConvertApiError({
            code: 'JOB_NOT_FOUND',
            message: `Upload "${uid}" was not completed or has expired.`,
            statusCode: 400,
          });
        }
        inputSummary.push({
          uploadId: up.uploadId,
          filename: up.filename,
          mimeType: up.mimeType,
          sizeBytes: up.sizeBytes,
          sequenceOrder: index + 1,
        });
        originalTotalBytes += up.sizeBytes;
      });
    } else {
      throw new FileConvertApiError({
        code: 'UNSUPPORTED_FORMAT',
        message: 'At least one uploadId or sourceJobOutputId is required.',
        statusCode: 400,
      });
    }

    const jobId = makeId('job');
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ONE_HOUR_MS).toISOString();

    const {outputs, archiveOutput, extractedText} = buildMockOutputsForTool({
      tool,
      jobId,
      inputFilenames: inputSummary.map((i) => i.filename),
      originalTotalBytes,
      settings: req.settings,
    });

    const jobRecord: MockJobRecord = {
      jobId,
      toolId: tool.toolId,
      status: 'queued',
      stage: 'Queued for worker',
      progress: null,
      createdAt,
      expiresAt,
      originalTotalBytes,
      inputSummary,
      outputs,
      archiveOutput,
      extractedText,
      pollCount: 0,
      isMockResult: true,
    };

    // Index outputs so tool chaining can reference them immediately once completed
    outputs.forEach((output) => {
      if (output.uploadId) {
        this.uploads.set(output.uploadId, {
          uploadId: output.uploadId,
          toolId: tool.toolId,
          filename: output.filename,
          sizeBytes: output.sizeBytes,
          mimeType: output.mimeType,
          status: 'uploaded',
          etag: `mock-etag-${output.outputId}`,
          expiresAt,
        });
      }
      this.outputToUploadIndex.set(output.outputId, {jobId, output});
    });

    this.jobs.set(jobId, jobRecord);
    this.idempotencyMap.set(req.idempotencyKey, jobId);
    this.jobsUsed += 1;
    this.bytesUsed += originalTotalBytes;

    return {
      jobId,
      status: 'queued',
      stage: 'Queued for worker',
      expiresAt,
    };
  }

  public async getJob(jobId: string): Promise<JobStatusResponse> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new FileConvertApiError({
        code: 'JOB_NOT_FOUND',
        message: 'Job not found.',
        statusCode: 404,
      });
    }

    if (new Date(job.expiresAt).getTime() <= Date.now() || job.status === 'expired') {
      job.status = 'expired';
      job.stage = 'Expired';
      job.outputs = [];
      job.archiveOutput = undefined;
      job.extractedText = undefined;
      return {...job};
    }

    if (job.status === 'cancelled' || job.status === 'failed' || job.status === 'completed') {
      return {...job};
    }

    job.pollCount += 1;
    if (job.pollCount === 1) {
      job.status = 'processing';
      job.stage = 'Validating signature';
      job.progress = 28;
    } else if (job.pollCount === 2) {
      const tool = getToolById(job.toolId);
      job.status = 'processing';
      job.stage = tool?.isOcr ? 'Running OCR' : 'Converting';
      job.progress = 68;
    } else if (job.pollCount === 3 && (getToolById(job.toolId)?.multiOutput ?? false)) {
      job.status = 'processing';
      job.stage = 'Packaging output';
      job.progress = 90;
    } else {
      job.status = 'completed';
      job.stage = 'Completed';
      job.progress = 100;
    }

    return {...job};
  }

  public async getDownloadUrl(
    jobId: string,
    options: {outputId?: string; archive?: boolean},
  ): Promise<DownloadUrlResponse> {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new FileConvertApiError({
        code: 'JOB_NOT_FOUND',
        message: 'Job not found.',
        statusCode: 404,
      });
    }

    if (new Date(job.expiresAt).getTime() <= Date.now() || job.status === 'expired' || job.status === 'cancelled') {
      throw new FileConvertApiError({
        code: 'JOB_EXPIRED',
        message: 'The 1-hour retention window has ended or the files were deleted.',
        statusCode: 410,
      });
    }

    const target = options.archive
      ? job.archiveOutput
      : job.outputs.find((o) => o.outputId === options.outputId) || job.outputs[0];

    if (!target) {
      throw new FileConvertApiError({
        code: 'JOB_NOT_FOUND',
        message: 'Output file not found.',
        statusCode: 404,
      });
    }

    const demoPayload =
      job.extractedText ||
      `${MOCK_DEMO_LABEL}\nTool: ${job.toolId}\nMock Output Filename: ${target.filename}\nOriginal Bytes: ${job.originalTotalBytes}\nMock Output Bytes: ${target.sizeBytes}\nExpires At: ${job.expiresAt}\n`;

    return {
      downloadUrl: '#mock-download',
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      filename: target.filename,
      isMock: true,
      mockContent: demoPayload,
    };
  }

  public async deleteJob(jobId: string): Promise<DeleteJobResponse> {
    const job = this.jobs.get(jobId);
    const deletedAt = new Date().toISOString();
    if (job) {
      job.status = 'cancelled';
      job.stage = 'Deleted by user';
      job.outputs = [];
      job.archiveOutput = undefined;
      job.extractedText = undefined;
      job.deletedAt = deletedAt;
    }
    return {
      jobId,
      status: 'cancelled',
      deletedAt,
    };
  }

  public async getUsage(): Promise<UsageResponse> {
    const dailyLimit = this.authUser
      ? DEFAULT_LIMITS.registeredFreeDailyJobsLimit
      : DEFAULT_LIMITS.guestDailyJobsLimit;
    return {
      planId: 'FREE',
      actorType: this.authUser ? 'user' : 'guest',
      jobsUsed: this.jobsUsed,
      dailyJobsLimit: dailyLimit,
      bytesUsed: this.bytesUsed,
      dailyBytesLimit: dailyLimit * DEFAULT_LIMITS.maxBatchTotalBytes,
      maxFileBytes: DEFAULT_LIMITS.maxFileSizeBytes,
      activeJobsCount: 0,
      concurrencyLimit: DEFAULT_LIMITS.guestConcurrencyLimit,
      resetAt: nextUtcMidnightIso(),
    };
  }

  public async getMe(): Promise<MeResponse> {
    return {
      authenticated: !!this.authUser,
      actorType: this.authUser ? 'user' : 'guest',
      planId: 'FREE',
      email: this.authUser?.email,
      firstName: this.authUser?.firstName,
      lastName: this.authUser?.lastName,
      company: this.authUser?.company,
      countryCode: this.authUser?.countryCode || '+971',
      mobileNumber: this.authUser?.mobileNumber,
      defaultStripMetadata: this.defaultStripMetadata,
      isMockAuth: true,
    };
  }

  public async getRecentJobs(): Promise<RecentJobHistoryItem[]> {
    return Array.from(this.jobs.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((job) => {
        const expired = new Date(job.expiresAt).getTime() <= Date.now();
        return {
          jobId: job.jobId,
          toolId: job.toolId,
          toolTitle: getToolById(job.toolId)?.title || job.toolId,
          status: expired && job.status !== 'cancelled' ? 'expired' : job.status,
          createdAt: job.createdAt,
          expiresAt: job.expiresAt,
          originalTotalBytes: job.originalTotalBytes,
          outputCount: job.outputs.length,
        };
      });
  }

  public async mockLogin(req: AuthRequest): Promise<AuthResponse> {
    this.authUser = {
      ...(this.authUser || {}),
      email: req.email.trim().toLowerCase(),
    };
    return {
      authenticated: true,
      email: this.authUser.email,
      planId: 'FREE',
      isMockAuth: true,
    };
  }

  public async mockRegister(req: RegisterRequest): Promise<AuthResponse> {
    return {
      authenticated: false,
      requiresLogin: true,
      email: req.email.trim().toLowerCase(),
      planId: 'FREE',
      isMockAuth: true,
    };
  }

  public async mockLogout(): Promise<void> {
    this.authUser = null;
  }

  public async updatePreferences(prefs: {defaultStripMetadata: boolean}): Promise<MeResponse> {
    this.defaultStripMetadata = prefs.defaultStripMetadata;
    return this.getMe();
  }

  public async updateProfile(req: UpdateProfileRequest): Promise<MeResponse> {
    if (this.authUser) {
      this.authUser = {
        ...this.authUser,
        firstName: req.firstName,
        lastName: req.lastName,
        company: req.company,
        countryCode: req.countryCode,
        mobileNumber: req.mobileNumber,
      };
    }
    return this.getMe();
  }

  public async forgotPassword(_email: string): Promise<ForgotPasswordResponse> {
    return {
      sent: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
      devResetUrl: '/reset-password?token=mock_demo_reset_token_123456',
    };
  }

  public async resetPassword(_token: string, _password: string): Promise<ResetPasswordResponse> {
    return {
      reset: true,
      message: 'Your password has been updated. You can now sign in.',
    };
  }

  public async verifyOtp(email: string, _otpCode: string): Promise<VerifyOtpResponse> {
    return {
      verified: true,
      email: email.trim().toLowerCase(),
      message: 'Email verified successfully! You can now sign in.',
    };
  }

  public async resendOtp(_email: string): Promise<ResendOtpResponse> {
    return {
      sent: true,
      resendsUsed: 1,
      resendsRemaining: 2,
      cooldownSeconds: 30,
      message: 'New 6-digit verification code sent (2 of 3 resends remaining).',
      devOtpCode: '123456',
    };
  }
}
