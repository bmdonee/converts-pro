import {
  type ApiEnvelope,
  type ApiErrorEnvelope,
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
  type ErrorCode,
  type FileConvertApi,
  FileConvertApiError,
  type GuestSessionResponse,
  type InitiateUploadRequest,
  type InitiateUploadResponse,
  type JobStatusResponse,
  type MeResponse,
  type RecentJobHistoryItem,
  type UsageResponse,
} from '@/contracts/api';

const DEFAULT_BASE_URL = '/api';

export class ProductionHttpAdapter implements FileConvertApi {
  public readonly mode = 'live' as const;
  private readonly baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = (baseUrl || process.env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  private async requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    let response: Response;

    try {
      const headers: Record<string, string> = {
        ...(init.body ? {'Content-Type': 'application/json'} : {}),
        ...((init.headers as Record<string, string>) || {}),
      };
      response = await fetch(url, {
        ...init,
        credentials: 'include',
        headers,
      });
    } catch {
      throw new FileConvertApiError({
        code: 'NETWORK_OR_CORS_BLOCKED',
        message: 'Unable to reach the conversion API. Check your connection or browser extensions and try again.',
        statusCode: 0,
      });
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errEnv = parsed as ApiErrorEnvelope | null;
      const code: ErrorCode = errEnv?.error?.code || (response.status === 410 ? 'JOB_EXPIRED' : response.status === 429 ? 'QUOTA_EXCEEDED' : 'PROCESSING_FAILED');
      throw new FileConvertApiError({
        code,
        message: errEnv?.error?.message || `API request failed (${response.status}).`,
        statusCode: response.status,
        requestId: errEnv?.requestId,
        details: errEnv?.error?.details,
      });
    }

    const envelope = parsed as ApiEnvelope<T>;
    return envelope.data;
  }

  public async ensureGuestSession(): Promise<GuestSessionResponse> {
    return this.requestJson<GuestSessionResponse>('/v1/guest/sessions', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  public async initiateUpload(req: InitiateUploadRequest): Promise<InitiateUploadResponse> {
    return this.requestJson<InitiateUploadResponse>('/v1/uploads/initiate', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  public async uploadToPresignedUrl(
    presignedPutUrl: string,
    file: File | Blob,
    requiredHeaders: Record<string, string>,
    onProgress?: (percent: number) => void,
  ): Promise<{etag: string}> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', presignedPutUrl, true);

      Object.entries(requiredHeaders).forEach(([key, value]) => {
        xhr.setRequestHeader(key, value);
      });

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const etag = xhr.getResponseHeader('ETag') || xhr.getResponseHeader('etag') || '';
          resolve({etag: etag.replace(/"/g, '')});
        } else {
          reject(
            new FileConvertApiError({
              code: 'NETWORK_OR_CORS_BLOCKED',
              message: `Direct storage upload returned status ${xhr.status}. Check CORS or retry.`,
              statusCode: xhr.status,
            }),
          );
        }
      };

      xhr.onerror = () => {
        reject(
          new FileConvertApiError({
            code: 'NETWORK_OR_CORS_BLOCKED',
            message:
              'Direct file upload was blocked by a network rule, firewall, or browser privacy extension. Disable blockers for this domain and retry.',
            statusCode: 0,
          }),
        );
      };

      xhr.send(file);
    });
  }

  public async completeUpload(uploadId: string, req: CompleteUploadRequest): Promise<CompleteUploadResponse> {
    return this.requestJson<CompleteUploadResponse>(`/v1/uploads/${encodeURIComponent(uploadId)}/complete`, {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  public async createJob(req: CreateJobRequest): Promise<CreateJobResponse> {
    return this.requestJson<CreateJobResponse>('/v1/jobs', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  public async getJob(jobId: string): Promise<JobStatusResponse> {
    return this.requestJson<JobStatusResponse>(`/v1/jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
    });
  }

  public async getDownloadUrl(
    jobId: string,
    options: {outputId?: string; archive?: boolean},
  ): Promise<DownloadUrlResponse> {
    const params = new URLSearchParams();
    if (options.outputId) params.set('outputId', options.outputId);
    if (options.archive) params.set('archive', 'true');
    const query = params.toString();
    return this.requestJson<DownloadUrlResponse>(
      `/v1/jobs/${encodeURIComponent(jobId)}/download-url${query ? `?${query}` : ''}`,
      {method: 'GET'},
    );
  }

  public async deleteJob(jobId: string): Promise<DeleteJobResponse> {
    return this.requestJson<DeleteJobResponse>(`/v1/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    });
  }

  public async getUsage(): Promise<UsageResponse> {
    return this.requestJson<UsageResponse>('/v1/usage', {method: 'GET'});
  }

  public async getMe(): Promise<MeResponse> {
    return this.requestJson<MeResponse>('/v1/me', {method: 'GET'});
  }

  public async getRecentJobs(): Promise<RecentJobHistoryItem[]> {
    // Live backend optional history endpoint or derived list; returns empty if unauthenticated
    try {
      return await this.requestJson<RecentJobHistoryItem[]>('/v1/jobs', {method: 'GET'});
    } catch {
      return [];
    }
  }

  public async mockLogin(req: AuthRequest): Promise<AuthResponse> {
    return this.requestJson<AuthResponse>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  public async mockRegister(req: RegisterRequest): Promise<AuthResponse> {
    return this.requestJson<AuthResponse>('/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  }

  public async mockLogout(): Promise<void> {
    await this.requestJson<unknown>('/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  public async updatePreferences(prefs: {defaultStripMetadata: boolean}): Promise<MeResponse> {
    return this.requestJson<MeResponse>('/v1/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    });
  }

  public async updateProfile(req: UpdateProfileRequest): Promise<MeResponse> {
    return this.requestJson<MeResponse>('/v1/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(req),
    });
  }

  public async forgotPassword(email: string): Promise<ForgotPasswordResponse> {
    return this.requestJson<ForgotPasswordResponse>('/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({email}),
    });
  }

  public async resetPassword(token: string, password: string): Promise<ResetPasswordResponse> {
    return this.requestJson<ResetPasswordResponse>('/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({token, password}),
    });
  }

  public async verifyOtp(email: string, otpCode: string): Promise<VerifyOtpResponse> {
    return this.requestJson<VerifyOtpResponse>('/v1/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({email, otpCode}),
    });
  }

  public async resendOtp(email: string): Promise<ResendOtpResponse> {
    return this.requestJson<ResendOtpResponse>('/v1/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({email}),
    });
  }
}
