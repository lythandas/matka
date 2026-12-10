// Real upload progress bar: bytes actually sent (XHR upload events),
// aggregated over the whole batch. No speed, no ETA — the progression only.
// Same rendering on desktop and mobile.
import { useTranslation } from 'react-i18next';
import { Progress } from '@/components/ui/progress';
import { UploadProgressState } from '@/utils/upload';

interface UploadProgressBarProps {
  state: UploadProgressState;
}

export function UploadProgressBar({ state }: UploadProgressBarProps) {
  const { t } = useTranslation();

  const label =
    state.phase === 'processing'
      ? t('common.processingMedia')
      : `${Math.round(state.percent)} %`;

  return (
    <div className="w-full">
      <Progress value={state.percent} className="h-2" />
      <p className="text-sm text-center text-primary mt-1">
        {state.fileCount > 1
          ? `${t('common.uploadFileOf', { current: state.fileIndex, total: state.fileCount })} · ${label}`
          : label}
      </p>
    </div>
  );
}
