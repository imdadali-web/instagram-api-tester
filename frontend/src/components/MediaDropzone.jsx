import { useEffect, useRef, useState } from 'react';
import { deleteMedia, uploadMedia } from '../services/apiClient.js';
import {
  createInitialUploadState,
  handleFileSelection,
  handleRemoveMedia,
} from '../utils/mediaUploadState.js';
import { DEFAULT_MAX_SIZE_MB } from '../utils/validators.js';
import { Badge, Button } from './ui/Primitives.jsx';

function formatBytes(byteSize) {
  if (!Number.isFinite(byteSize) || byteSize <= 0) return '0 KB';
  if (byteSize >= 1024 * 1024) {
    return `${(byteSize / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(byteSize / 1024))} KB`;
}

export default function MediaDropzone({
  uploadedMedia = null,
  onMediaChange,
  mediaConfig = null,
  disabled = false,
}) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadState, setUploadState] = useState(() => createInitialUploadState(uploadedMedia));

  useEffect(() => {
    setUploadState((prev) => ({
      ...prev,
      uploadedMedia,
      status: uploadedMedia ? 'uploaded' : prev.status === 'uploading' ? 'uploading' : 'idle',
      progress: uploadedMedia ? 100 : prev.progress,
    }));
  }, [uploadedMedia]);

  function applyState(nextState) {
    setUploadState(nextState);
    if (nextState.uploadedMedia !== uploadedMedia) {
      onMediaChange?.(nextState.uploadedMedia);
    }
  }

  async function processFiles(fileList) {
    if (disabled || uploadState.status === 'uploading') return;
    await handleFileSelection({
      files: fileList,
      mediaConfig,
      currentMedia: uploadState.uploadedMedia,
      uploadMediaFn: uploadMedia,
      deleteMediaFn: deleteMedia,
      onStateChange: applyState,
    });
  }

  async function onRemoveClick() {
    if (disabled || uploadState.status === 'uploading') return;
    await handleRemoveMedia({
      currentMedia: uploadState.uploadedMedia,
      deleteMediaFn: deleteMedia,
      onStateChange: applyState,
    });
  }

  function openFilePicker() {
    if (disabled || uploadState.status === 'uploading') return;
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
  }

  const maxMb = mediaConfig?.maxSizeMb || DEFAULT_MAX_SIZE_MB;

  return (
    <div className="space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        disabled={disabled || uploadState.status === 'uploading'}
        onChange={(e) => processFiles(e.target.files)}
        className="sr-only"
        aria-label="Upload image file"
      />

      {!uploadState.uploadedMedia ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={openFilePicker}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openFilePicker();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            processFiles(e.dataTransfer?.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]/30 ${
            isDragging
              ? 'border-[#6366F1] bg-[#EEF2FF]/70'
              : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#6366F1]/60 hover:bg-[#F8FAFC]/80'
          } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
        >
          <div className="mb-2.5 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-[#E2E8F0] text-[#6366F1] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
          </div>
          <p className="text-sm font-medium text-[#111827]">
            {uploadState.status === 'uploading'
              ? `Uploading image (${uploadState.progress}%)...`
              : 'Drag and drop an image here, or browse'}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            JPEG, JPG, or PNG up to {maxMb} MB (single image)
          </p>

          {uploadState.status === 'uploading' && (
            <div className="mt-3.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full bg-[#6366F1] transition-all"
                style={{ width: `${uploadState.progress}%` }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <img
                src={uploadState.uploadedMedia.previewUrl}
                alt={uploadState.uploadedMedia.originalFilename}
                className="h-14 w-14 shrink-0 rounded-lg border border-[#E2E8F0] bg-white object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#111827]">
                  {uploadState.uploadedMedia.originalFilename}
                </p>
                <p className="text-xs text-[#64748B]">
                  {uploadState.uploadedMedia.mimeType} · {formatBytes(uploadState.uploadedMedia.byteSize)}
                </p>
                <div className="mt-1">
                  <Badge variant={uploadState.uploadedMedia.isPublicHttps ? 'success' : 'warning'}>
                    {uploadState.uploadedMedia.isPublicHttps
                      ? 'Public HTTPS ready'
                      : 'Local storage preview only'}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || uploadState.status === 'uploading'}
                onClick={openFilePicker}
              >
                {uploadState.status === 'uploading' ? `Uploading ${uploadState.progress}%` : 'Replace'}
              </Button>
              <Button
                variant="dangerOutline"
                size="sm"
                disabled={disabled || uploadState.status === 'uploading'}
                onClick={onRemoveClick}
              >
                Remove
              </Button>
            </div>
          </div>

          {uploadState.status === 'uploading' && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full bg-[#6366F1] transition-all"
                style={{ width: `${uploadState.progress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {uploadState.error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
        >
          {uploadState.error}
        </div>
      )}
    </div>
  );
}
