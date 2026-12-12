import { useEffect, useState } from 'react';
import { resolveUploadPreviewSrc } from '../utils/mediaUploadState.js';
import { PlatformBadge } from './PlatformBadge.jsx';
import { Badge } from './ui/Primitives.jsx';

export default function ImagePreviewPanel({
  mediaMode = 'upload',
  uploadedMedia = null,
  imageUrl = '',
  isUrlValidForPreview = false,
  imageFile = null,
  caption = '',
  accountLabel = null,
  platform = null,
}) {
  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const [urlStatus, setUrlStatus] = useState('idle');
  const [fileObjectUrl, setFileObjectUrl] = useState(null);

  useEffect(() => {
    if (mediaMode !== 'url' || !trimmedUrl || !isUrlValidForPreview) {
      setUrlStatus('idle');
      return;
    }
    setUrlStatus('loading');
  }, [mediaMode, trimmedUrl, isUrlValidForPreview]);

  useEffect(() => {
    if (mediaMode !== 'upload' || !imageFile) {
      setFileObjectUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setFileObjectUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [mediaMode, imageFile]);

  const activeImageSrc = resolveUploadPreviewSrc({
    mediaMode,
    uploadedMedia,
    localObjectUrl: fileObjectUrl,
    imageUrl: trimmedUrl,
    isUrlValidForPreview,
  });

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
          Live Post Preview
        </span>

        {mediaMode === 'url' && urlStatus === 'loading' && (
          <Badge variant="neutral">Loading preview...</Badge>
        )}
        {mediaMode === 'url' && urlStatus === 'loaded' && (
          <Badge variant="success">Preview ready</Badge>
        )}
        {mediaMode === 'upload' && activeImageSrc && (
          <Badge variant="success">
            {uploadedMedia ? 'Uploaded image ready' : 'Local file ready'}
          </Badge>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {platform && <PlatformBadge platform={platform} />}
            <span className="truncate text-xs font-semibold text-[#111827]">
              {accountLabel || 'Selected Account'}
            </span>
          </div>
          <span className="text-[11px] text-[#64748B]">Draft</span>
        </div>

        <div className="p-4 space-y-3">
          {mediaMode === 'text' ? (
            <div className="min-h-[120px] rounded-lg bg-[#F8FAFC] p-3.5 text-sm text-[#111827] whitespace-pre-wrap break-words">
              {caption.trim() || (
                <span className="text-[#94A3B8]">
                  Enter post text content to preview your Facebook Page update.
                </span>
              )}
            </div>
          ) : !activeImageSrc ? (
            <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 text-center text-xs text-[#64748B]">
              {mediaMode === 'upload'
                ? 'Upload a JPEG, JPG, or PNG image file to preview before publishing.'
                : 'Enter a valid http:// or https:// image URL to preview before publishing.'}
            </div>
          ) : mediaMode === 'url' && urlStatus === 'error' ? (
            <div
              role="status"
              className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-3 text-xs text-[#92400E]"
            >
              Warning: The image could not be loaded in browser preview (hotlink or CORS restriction).
              You can still attempt publishing if the URL is publicly accessible.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <img
                src={activeImageSrc}
                alt="Post preview"
                onLoad={() => mediaMode === 'url' && setUrlStatus('loaded')}
                onError={() => mediaMode === 'url' && setUrlStatus('error')}
                className="mx-auto max-h-72 w-full object-contain"
              />
            </div>
          )}

          {mediaMode !== 'text' && caption.trim() && (
            <p className="text-xs leading-relaxed text-[#111827] whitespace-pre-wrap break-words">
              {caption.trim()}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
