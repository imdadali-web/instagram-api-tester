import { useEffect, useState } from 'react';

export default function ImagePreviewPanel({ imageUrl, isUrlValidForPreview, caption }) {
  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const [status, setStatus] = useState('idle');

  useEffect(() => {
    if (!trimmedUrl || !isUrlValidForPreview) {
      setStatus('idle');
      return;
    }
    setStatus('loading');
  }, [trimmedUrl, isUrlValidForPreview]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Post Preview
        </h3>
        {status === 'loading' && (
          <span className="text-xs text-slate-500">Loading image preview...</span>
        )}
        {status === 'loaded' && (
          <span className="text-xs font-medium text-emerald-700">Preview ready</span>
        )}
      </div>

      {!trimmedUrl || !isUrlValidForPreview ? (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 text-center text-xs text-slate-500">
          Enter a valid http:// or https:// image URL to preview your post before publishing.
        </div>
      ) : (
        <div className="space-y-3">
          {status === 'error' ? (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800"
            >
              Warning: The image could not be previewed in the browser (the remote host may block
              hotlinking or be unreachable). You can still attempt publishing if the URL is
              publicly accessible to Instagram.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <img
                src={trimmedUrl}
                alt="Instagram post preview"
                onLoad={() => setStatus('loaded')}
                onError={() => setStatus('error')}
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
