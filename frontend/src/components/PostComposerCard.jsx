import { useEffect, useRef, useState } from 'react';
import ImagePreviewPanel from './ImagePreviewPanel.jsx';
import MediaDropzone from './MediaDropzone.jsx';
import { PlatformBadge } from './PlatformBadge.jsx';
import { validatePostForm } from '../utils/validators.js';

function createDraftKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function PostComposerCard({
  accounts = [],
  providersById = {},
  selectedAccountId,
  onSelectAccount,
  mediaConfig = null,
  publishMode = 'mock',
  onSubmit,
  isPublishing = false,
}) {
  const activeAccounts = accounts.filter((a) => a.status === 'active');
  const selectedAccount = activeAccounts.find((a) => a.id === selectedAccountId) || null;
  const provider = selectedAccount ? providersById[selectedAccount.platform] || null : null;

  const supportsTextOnly = Boolean(provider?.capabilities?.supportsTextOnly);
  const supportsUpload = Boolean(provider?.capabilities?.supportsImageUpload ?? true);
  const maxCaption = provider?.capabilities?.maxCaptionLength || 2200;

  const [mediaMode, setMediaMode] = useState('upload');
  const [uploadedMedia, setUploadedMedia] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [clientErrors, setClientErrors] = useState([]);
  const draftKeyRef = useRef(createDraftKey());

  useEffect(() => {
    draftKeyRef.current = createDraftKey();
  }, [selectedAccountId, mediaMode, uploadedMedia?.id, imageUrl, caption]);

  useEffect(() => {
    if (!provider) return;
    if (mediaMode === 'text' && !supportsTextOnly) {
      setMediaMode('upload');
    } else if (mediaMode === 'upload' && !supportsUpload) {
      setMediaMode('url');
    }
    setClientErrors([]);
  }, [selectedAccountId, provider, mediaMode, supportsTextOnly, supportsUpload]);

  const isLiveInstagramUploadBlocked = Boolean(
    selectedAccount?.platform === 'instagram' &&
      publishMode === 'live' &&
      !selectedAccount.isMock &&
      mediaMode === 'upload' &&
      mediaConfig &&
      !mediaConfig.isPublicHttpsConfigured
  );

  const validation = validatePostForm({
    accountId: selectedAccountId,
    account: selectedAccount,
    provider,
    publishMode,
    mediaMode,
    uploadedMedia,
    imageUrl,
    caption,
    mediaConfig,
  });

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (isPublishing || !selectedAccount || isLiveInstagramUploadBlocked) return;

    if (!validation.valid) {
      setClientErrors(validation.errors);
      return;
    }

    setClientErrors([]);
    const ok = await onSubmit({
      accountId: selectedAccount.id,
      mediaId: mediaMode === 'upload' ? uploadedMedia?.id : undefined,
      imageUrl: mediaMode === 'url' ? imageUrl.trim() : '',
      caption,
      idempotencyKey: draftKeyRef.current,
    });

    if (ok) {
      setUploadedMedia(null);
      setImageUrl('');
      setCaption('');
      draftKeyRef.current = createDraftKey();
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-slate-900">Create Post</h2>
        <p className="text-sm text-slate-600">
          Select a connected account, upload your image, review the preview, and publish strictly to that
          target account.
        </p>
      </div>

      <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
        <div>
          <label htmlFor="targetAccount" className="block text-sm font-medium text-slate-700">
            Target Account <span className="text-rose-600">*</span>
          </label>
          <select
            id="targetAccount"
            value={selectedAccountId}
            onChange={(e) => onSelectAccount(e.target.value)}
            disabled={isPublishing || activeAccounts.length === 0}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100"
          >
            <option value="">
              {activeAccounts.length === 0 ? 'No active connected accounts' : 'Select an account...'}
            </option>
            {activeAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                [{acc.platform === 'instagram' ? 'Instagram' : 'Facebook Page'}] {acc.displayName}
                {acc.username ? ` (@${acc.username})` : ''}
                {acc.isMock ? ' (Mock)' : ''}
              </option>
            ))}
          </select>

          {selectedAccount && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <PlatformBadge platform={selectedAccount.platform} />
              <span>
                Publishing strictly to <strong>{selectedAccount.displayName}</strong>
              </span>
            </div>
          )}
        </div>

        {selectedAccount && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="block text-sm font-medium text-slate-700">Post Format</span>
              <button
                type="button"
                onClick={() => {
                  setMediaMode((prev) => (prev === 'url' ? 'upload' : 'url'));
                  setClientErrors([]);
                }}
                className="text-xs font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
              >
                {mediaMode === 'url' ? 'Switch back to file upload' : 'Or use an external Image URL'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {supportsUpload && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaMode('upload');
                    setClientErrors([]);
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    mediaMode === 'upload'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Upload Image
                </button>
              )}

              {supportsTextOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaMode('text');
                    setClientErrors([]);
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    mediaMode === 'text'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Text Only
                </button>
              )}

              {mediaMode === 'url' && (
                <span className="inline-flex items-center rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white">
                  Manual Image URL
                </span>
              )}
            </div>
          </div>
        )}

        {mediaMode === 'upload' && supportsUpload && (
          <div className="space-y-2.5">
            <label className="block text-sm font-medium text-slate-700">
              Image Upload <span className="text-rose-600">*</span>
            </label>
            <MediaDropzone
              uploadedMedia={uploadedMedia}
              onMediaChange={(nextMedia) => {
                setUploadedMedia(nextMedia);
                if (clientErrors.length) setClientErrors([]);
              }}
              mediaConfig={mediaConfig}
              disabled={isPublishing}
            />

            {isLiveInstagramUploadBlocked && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"
              >
                <p className="font-semibold">Public HTTPS media storage is not configured</p>
                <p className="mt-1">
                  Meta&apos;s Instagram Graph API requires a publicly reachable <code>https://</code> media URL
                  to publish images in Live Mode. Configure S3, Cloudinary, or a public{' '}
                  <code>MEDIA_PUBLIC_BASE_URL</code> in <code>backend/.env</code>, test safely in Mock Mode,
                  or switch to the optional <strong>Image URL</strong> toggle.
                </p>
              </div>
            )}
          </div>
        )}

        {mediaMode === 'url' && (
          <div>
            <label htmlFor="imageUrl" className="block text-sm font-medium text-slate-700">
              Public Image URL (Optional Secondary Mode) <span className="text-rose-600">*</span>
            </label>
            <input
              id="imageUrl"
              type="url"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                if (clientErrors.length) setClientErrors([]);
              }}
              placeholder="https://example.com/photo.jpg"
              disabled={isPublishing}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100"
            />
          </div>
        )}

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="caption" className="block text-sm font-medium text-slate-700">
              {mediaMode === 'text' ? 'Post Text' : 'Caption'}{' '}
              {mediaMode === 'text' ? (
                <span className="text-rose-600">*</span>
              ) : (
                <span className="text-xs font-normal text-slate-500">(optional)</span>
              )}
            </label>
            <span
              className={`text-xs ${
                caption.trim().length > maxCaption ? 'font-semibold text-rose-600' : 'text-slate-500'
              }`}
            >
              {caption.trim().length} / {maxCaption}
            </span>
          </div>
          <textarea
            id="caption"
            rows={4}
            value={caption}
            onChange={(e) => {
              setCaption(e.target.value);
              if (clientErrors.length) setClientErrors([]);
            }}
            placeholder={
              mediaMode === 'text'
                ? 'Write your Facebook Page post text...'
                : 'Write a caption for your post...'
            }
            disabled={isPublishing}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-100"
          />
        </div>

        <ImagePreviewPanel
          mediaMode={mediaMode}
          uploadedMedia={uploadedMedia}
          imageUrl={imageUrl}
          isUrlValidForPreview={validation.isUrlValidForPreview}
          caption={caption}
          accountLabel={selectedAccount?.displayName || null}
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

        <div className="flex items-center justify-end pt-1">
          <button
            type="submit"
            disabled={isPublishing || !selectedAccount || isLiveInstagramUploadBlocked}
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
