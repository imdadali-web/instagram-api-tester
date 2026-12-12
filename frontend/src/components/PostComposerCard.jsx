import { useEffect, useRef, useState } from 'react';
import ImagePreviewPanel from './ImagePreviewPanel.jsx';
import MediaDropzone from './MediaDropzone.jsx';
import { PlatformBadge } from './PlatformBadge.jsx';
import { IconAlert, IconClock } from './ui/Icons.jsx';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
  Tabs,
  Textarea,
} from './ui/Primitives.jsx';
import {
  formatLocalDateTime,
  getDefaultScheduleInputs,
  getLocalTimeZoneName,
  localDateTimeToUtcIso,
} from '../utils/calendarUtils.js';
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
  initialTiming = 'now',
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
  const [publishTiming, setPublishTiming] = useState(
    initialTiming === 'schedule' ? 'schedule' : 'now'
  );
  const [scheduleDate, setScheduleDate] = useState(() => getDefaultScheduleInputs(30).date);
  const [scheduleTime, setScheduleTime] = useState(() => getDefaultScheduleInputs(30).time);
  const [clientErrors, setClientErrors] = useState([]);
  const draftKeyRef = useRef(createDraftKey());

  useEffect(() => {
    if (initialTiming === 'schedule') {
      setPublishTiming('schedule');
    }
  }, [initialTiming]);

  useEffect(() => {
    draftKeyRef.current = createDraftKey();
  }, [selectedAccountId, mediaMode, uploadedMedia?.id, imageUrl, caption, publishTiming]);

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

  const computedUtcIso =
    publishTiming === 'schedule' ? localDateTimeToUtcIso(scheduleDate, scheduleTime) : null;
  const localTimeZone = getLocalTimeZoneName();

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (isPublishing || !selectedAccount || isLiveInstagramUploadBlocked) return;

    const combinedErrors = [...validation.errors];
    let scheduledAtUtc = null;
    if (publishTiming === 'schedule') {
      scheduledAtUtc = localDateTimeToUtcIso(scheduleDate, scheduleTime);
      if (!scheduledAtUtc) {
        combinedErrors.push('Select a valid schedule date and time.');
      } else if (Date.parse(scheduledAtUtc) <= Date.now()) {
        combinedErrors.push('Scheduled date and time must be in the future.');
      }
    }

    if (combinedErrors.length > 0) {
      setClientErrors(combinedErrors);
      return;
    }

    setClientErrors([]);
    const ok = await onSubmit({
      accountId: selectedAccount.id,
      mediaId: mediaMode === 'upload' ? uploadedMedia?.id : undefined,
      imageUrl: mediaMode === 'url' ? imageUrl.trim() : '',
      caption,
      publishTiming,
      scheduledAt: scheduledAtUtc,
      idempotencyKey: draftKeyRef.current,
    });

    if (ok) {
      setUploadedMedia(null);
      setImageUrl('');
      setCaption('');
      const nextDefaults = getDefaultScheduleInputs(30);
      setScheduleDate(nextDefaults.date);
      setScheduleTime(nextDefaults.time);
      draftKeyRef.current = createDraftKey();
    }
  }

  const formatOptions = [];
  if (supportsUpload) {
    formatOptions.push({ value: 'upload', label: 'Upload Image' });
  }
  if (supportsTextOnly) {
    formatOptions.push({ value: 'text', label: 'Text Only' });
  }
  formatOptions.push({ value: 'url', label: 'Image URL' });

  return (
    <Card padding="p-6">
      <form onSubmit={handleFormSubmit} noValidate className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div>
            <FieldLabel htmlFor="targetAccount" required>
              Target Account
            </FieldLabel>
            <Select
              id="targetAccount"
              value={selectedAccountId}
              onChange={(e) => onSelectAccount(e.target.value)}
              disabled={isPublishing || activeAccounts.length === 0}
              className="mt-1.5 w-full"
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
            </Select>

            {selectedAccount && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <PlatformBadge platform={selectedAccount.platform} />
                <span>
                  Publishing strictly to{' '}
                  <strong className="font-medium text-[#111827]">{selectedAccount.displayName}</strong>
                </span>
              </div>
            )}
          </div>

          {selectedAccount && (
            <div className="space-y-2">
              <FieldLabel>Post Format</FieldLabel>
              <Tabs
                value={mediaMode}
                onChange={(nextMode) => {
                  setMediaMode(nextMode);
                  setClientErrors([]);
                }}
                disabled={isPublishing}
                options={formatOptions}
              />
            </div>
          )}

          {mediaMode === 'upload' && supportsUpload && (
            <div className="space-y-2.5">
              <FieldLabel required>Image Upload</FieldLabel>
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
                  className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]"
                >
                  <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <div>
                    <p className="font-semibold">Public HTTPS media storage is not configured</p>
                    <p className="mt-1">
                      Meta&apos;s Instagram Graph API requires a publicly reachable <code>https://</code>{' '}
                      media URL in Live Mode. Configure S3, Cloudinary, or a public{' '}
                      <code>MEDIA_PUBLIC_BASE_URL</code> in <code>backend/.env</code>, or switch to the{' '}
                      <strong>Image URL</strong> tab.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {mediaMode === 'url' && (
            <div>
              <FieldLabel htmlFor="imageUrl" required>
                Public Image URL
              </FieldLabel>
              <Input
                id="imageUrl"
                type="url"
                value={imageUrl}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  if (clientErrors.length) setClientErrors([]);
                }}
                placeholder="https://example.com/photo.jpg"
                disabled={isPublishing}
                className="mt-1.5"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="caption" required={mediaMode === 'text'} optional={mediaMode !== 'text'}>
                {mediaMode === 'text' ? 'Post Text' : 'Caption'}
              </FieldLabel>
              <span
                className={`text-xs font-medium ${
                  caption.trim().length > maxCaption ? 'text-[#DC2626]' : 'text-[#64748B]'
                }`}
              >
                {caption.trim().length} / {maxCaption}
              </span>
            </div>
            <Textarea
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
              className="mt-1.5"
            />
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconClock className="h-4 w-4 text-[#6366F1]" />
                <span className="text-sm font-medium text-[#111827]">Publishing Timing</span>
              </div>
              <Tabs
                value={publishTiming}
                onChange={(nextTiming) => {
                  setPublishTiming(nextTiming);
                  setClientErrors([]);
                }}
                disabled={isPublishing}
                options={[
                  { value: 'now', label: 'Publish Now' },
                  { value: 'schedule', label: 'Schedule Post' },
                ]}
              />
            </div>

            {publishTiming === 'schedule' && (
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="scheduleDate" required>
                    Date ({localTimeZone})
                  </FieldLabel>
                  <Input
                    id="scheduleDate"
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => {
                      setScheduleDate(e.target.value);
                      if (clientErrors.length) setClientErrors([]);
                    }}
                    disabled={isPublishing}
                    className="mt-1"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="scheduleTime" required>
                    Time ({localTimeZone})
                  </FieldLabel>
                  <Input
                    id="scheduleTime"
                    type="time"
                    value={scheduleTime}
                    onChange={(e) => {
                      setScheduleTime(e.target.value);
                      if (clientErrors.length) setClientErrors([]);
                    }}
                    disabled={isPublishing}
                    className="mt-1"
                  />
                </div>
                {computedUtcIso && (
                  <p className="sm:col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#64748B]">
                    Will publish at <strong className="text-[#111827]">{formatLocalDateTime(computedUtcIso)}</strong>{' '}
                    ({localTimeZone}) · UTC: <code className="font-mono text-[#111827]">{computedUtcIso}</code>
                  </p>
                )}
              </div>
            )}
          </div>

          {clientErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
            >
              <ul className="list-disc space-y-1 pl-4 text-xs">
                {clientErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-end pt-1">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isPublishing || !selectedAccount || isLiveInstagramUploadBlocked}
            >
              {isPublishing && (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                />
              )}
              {isPublishing
                ? publishTiming === 'schedule'
                  ? 'Scheduling...'
                  : 'Publishing...'
                : publishTiming === 'schedule'
                ? 'Schedule Post'
                : 'Publish Post'}
            </Button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-22">
            <ImagePreviewPanel
              mediaMode={mediaMode}
              uploadedMedia={uploadedMedia}
              imageUrl={imageUrl}
              isUrlValidForPreview={validation.isUrlValidForPreview}
              caption={caption}
              accountLabel={selectedAccount?.displayName || null}
              platform={selectedAccount?.platform || null}
            />
          </div>
        </div>
      </form>
    </Card>
  );
}
