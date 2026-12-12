import { useEffect, useState } from 'react';
import { resolveUploadPreviewSrc } from '../utils/mediaUploadState.js';

export default function ImagePreviewPanel({
  mediaMode = 'upload',
  uploadedMedia = null,
  imageUrl = '',
  isUrlValidForPreview = false,
  imageFile = null,
  caption = '',
  accountLabel = null,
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
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Post Preview {accountLabel ? `· ${accountLabel}` : ''}
        </h3>
        {mediaMode === 'url' && urlStatus === 'loading' && (
          <span className="text-xs text-slate-500">Loading preview...</span>
        )}
        {mediaMode === 'url' && urlStatus === 'loaded' && (
          <span className="text-xs font-medium text-emerald-700">Preview ready</span>
        )}
        {mediaMode === 'upload' && activeImageSrc && (
          <span className="text-xs font-medium text-emerald-700">
            {uploadedMedia ? 'Uploaded image ready' : 'Local file ready'}
          </span>
        )}
      </div>

      {mediaMode === 'text' ? (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-4 text-sm text-slate-800 whitespace-pre-wrap break-words">
          {caption.trim() || (
            <span className="text-slate-400">Enter post text content to preview your Facebook Page update.</span>
          )}
        </div>
      ) : !activeImageSrc ? (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 text-center text-xs text-slate-500">
          {mediaMode === 'upload'
            ? 'Upload a JPEG, JPG, or PNG image file to preview before publishing.'
            : 'Enter a valid http:// or https:// image URL to preview before publishing.'}
        </div>
      ) : (
        <div className="space-y-3">
          {mediaMode === 'url' && urlStatus === 'error' ? (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800"
            >
              Warning: The image could not be loaded in browser preview (hotlink or CORS restriction).
              You can still attempt publishing if the URL is publicly accessible.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <img
                src={activeImageSrc}
                alt="Post preview"
                onLoad={() => mediaMode === 'url' && setUrlStatus('loaded')}
                onError={() => mediaMode === 'url' && setUrlStatus('error')}
                className="mx-auto max-h-72 w-full object-contain"
              />
            </div>
          )}

          {caption.trim() && (
            <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 whitespace-pre-wrap break-words">
              {caption.trim()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
