import { useState } from 'react';
import ImagePreviewPanel from './ImagePreviewPanel.jsx';
import { validatePublishForm } from '../utils/validators.js';

export default function PostComposerCard({
  imageUrl,
  onImageUrlChange,
  caption,
  onCaptionChange,
  onSubmit,
  isPublishing,
  disabled = false,
  disabledReason = null,
}) {
  const [clientErrors, setClientErrors] = useState([]);
  const validation = validatePublishForm({ imageUrl, caption });

  function handleFormSubmit(event) {
    event.preventDefault();
    if (isPublishing || disabled) {
      return;
    }

    if (!validation.valid) {
      setClientErrors(validation.errors);
      return;
    }

    setClientErrors([]);
    onSubmit();
  }

  function handleUrlChange(nextUrl) {
    if (clientErrors.length > 0) {
      setClientErrors([]);
    }
    onImageUrlChange(nextUrl);
  }

  function handleCaptionChange(nextCaption) {
    if (clientErrors.length > 0) {
      setClientErrors([]);
    }
    onCaptionChange(nextCaption);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Compose Single-Image Post</h2>
          <p className="text-sm text-slate-600">
            Enter a publicly accessible image URL and optional caption to publish.
          </p>
        </div>
      </div>

      {disabledReason && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {disabledReason}
        </div>
      )}

      <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="imageUrl" className="block text-sm font-medium text-slate-700">
            Public Image URL <span className="text-rose-600">*</span>
          </label>
          <input
            id="imageUrl"
            name="imageUrl"
            type="url"
            value={imageUrl}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder="https://example.com/photo.jpg"
            disabled={isPublishing}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="caption" className="block text-sm font-medium text-slate-700">
              Caption <span className="text-xs font-normal text-slate-500">(optional)</span>
            </label>
            <span
              className={`text-xs ${
                caption.trim().length > 2200 ? 'font-semibold text-rose-600' : 'text-slate-500'
              }`}
            >
              {caption.trim().length} / 2200
            </span>
          </div>
          <textarea
            id="caption"
            name="caption"
            rows={4}
            value={caption}
            onChange={(e) => handleCaptionChange(e.target.value)}
            placeholder="Write a caption for your Instagram post..."
            disabled={isPublishing}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100"
          />
        </div>

        <ImagePreviewPanel
          imageUrl={imageUrl}
          isUrlValidForPreview={validation.isUrlValidForPreview}
          caption={caption}
        />

        {clientErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <ul className="list-disc space-y-1 pl-4">
              {clientErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={isPublishing || disabled}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isPublishing && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
              />
            )}
            {isPublishing ? 'Publishing...' : 'Publish Post'}
          </button>
        </div>
      </form>
    </section>
  );
}
